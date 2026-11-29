"""Document Explainer: upload any agreement/policy/bill → plain-language AI analysis.

Reuses: Document model (doc_type=EXPLAIN), Calculation model (kind=explain_chat),
gemini_service, pypdf text extraction, ocr_image — no new dependencies.
"""
from __future__ import annotations

import io

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from app.api.deps import get_current_user
from app.core.privacy import sha256_hex
from app.db.database import MongoSession, get_db
from app.db.models import Calculation, Document, User
from app.services import gemini_service, ocria_service

router = APIRouter(prefix="/explain", tags=["explain"])

_MAX_BYTES = 10 * 1024 * 1024
_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
_PDF_TYPE = "application/pdf"


def _extract_text_from_pdf(data: bytes) -> str:
    """PDF text extraction with pypdf and regex fallback."""
    # 1. Primary: pypdf
    try:
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(data))
        text = "\n".join(p.extract_text() or "" for p in reader.pages).strip()
        if len(text) >= 20:
            return text
    except Exception:
        pass

    # 2. Fallback: extract plain stream literal text from uncompressed PDF streams
    try:
        import re
        matches = re.findall(rb"\((.*?)\)\s*Tj", data)
        if matches:
            decoded = "".join(m.decode("latin1", errors="ignore") for m in matches).strip()
            if len(decoded) >= 20:
                return decoded
    except Exception:
        pass

    return ""


async def _get_text(file: UploadFile | None, pasted: str) -> tuple[str, str]:
    """Return (text, source_label). Uses local OCRia-nano model for all files."""
    if pasted and pasted.strip():
        return pasted.strip(), "pasted-text"

    if file is None:
        raise HTTPException(status_code=400, detail="Provide a file or paste text.")

    data = await file.read()
    if len(data) > _MAX_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 10 MB).")

    ct = (file.content_type or "").split(";")[0].strip()
    filename = file.filename or "document"

    # 1. Local OCRia-nano model runs on all document files (PDFs, images)
    try:
        ocria_text = await ocria_service.parse_document_async(data, ct or "application/pdf")
        if ocria_text and len(ocria_text.strip()) >= 20:
            return ocria_text.strip(), filename
    except Exception:
        pass

    # 2. For text files or direct PDF streams if OCRia missed
    if ct == _PDF_TYPE or filename.lower().endswith(".pdf"):
        text = _extract_text_from_pdf(data)
        if len(text.strip()) >= 20:
            return text, filename

    # 3. Plain text
    try:
        text = data.decode("utf-8", errors="replace").strip()
        if len(text) >= 20:
            return text, filename
    except Exception:
        pass

    raise HTTPException(
        status_code=422,
        detail="Could not extract readable text from this document using local OCRia-nano. Please ensure the file is clear or paste the text directly.",
    )


# ─── Endpoints ────────────────────────────────────────────────────────────────

@router.post("/analyze", status_code=201)
async def analyze(
    file: UploadFile | None = File(None),
    text: str = Form(""),
    label: str = Form("My document"),
    user: User = Depends(get_current_user),
    db: MongoSession = Depends(get_db),
):
    """Upload a single file (PDF/image/text) or paste text → structured plain-language analysis."""
    raw_text, source = await _get_text(file, text)
    label = (label.strip() or source)[:120]

    analysis = await gemini_service.explain_document(raw_text, label)

    doc = Document(
        user_id=user.id,
        case_id="",           # explainer docs are user-scoped, not case-scoped
        doc_type="EXPLAIN",
        redacted_text="",     # we do not store raw agreement text — privacy by default
        masked_fields=[],
        extracted_json={"label": label, "analysis": analysis, "raw_text_len": len(raw_text)},
        doc_sha256=sha256_hex(raw_text),
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    return {"doc_id": doc.id, "label": label, "analysis": analysis}


@router.post("/analyze-bundle", status_code=201)
async def analyze_bundle(
    files: list[UploadFile] = File(...),
    user: User = Depends(get_current_user),
    db: MongoSession = Depends(get_db),
):
    """Upload multiple documents in one request → individual analyses + cross-comparison matrix in 1 session."""
    if not files:
        raise HTTPException(status_code=400, detail="Please upload at least one document.")

    analyzed_docs = []
    for f in files:
        raw_text, filename = await _get_text(f, "")
        doc_analysis = await gemini_service.explain_document(raw_text, filename)
        doc = Document(
            user_id=user.id,
            case_id="",
            doc_type="EXPLAIN",
            redacted_text="",
            masked_fields=[],
            extracted_json={"label": filename, "analysis": doc_analysis, "raw_text_len": len(raw_text)},
            doc_sha256=sha256_hex(raw_text),
        )
        db.add(doc)
        db.commit()
        db.refresh(doc)
        analyzed_docs.append({
            "doc_id": doc.id,
            "label": filename,
            "analysis": doc_analysis,
        })

    # Generate cross-comparison across all analyzed documents
    comparison = await gemini_service.compare_documents(analyzed_docs)

    # Save session bundle as an EXPLAIN_BUNDLE document for persistent multi-doc chat
    bundle_label = f"Comparison: {', '.join(d['label'] for d in analyzed_docs[:3])}"
    bundle_doc = Document(
        user_id=user.id,
        case_id="",
        doc_type="EXPLAIN_BUNDLE",
        redacted_text="",
        masked_fields=[],
        extracted_json={
            "label": bundle_label,
            "documents": analyzed_docs,
            "comparison": comparison,
        },
        doc_sha256=sha256_hex(bundle_label),
    )
    db.add(bundle_doc)
    db.commit()
    db.refresh(bundle_doc)

    return {
        "bundle_id": bundle_doc.id,
        "label": bundle_label,
        "documents": analyzed_docs,
        "comparison": comparison,
    }


@router.get("/history")
def history(
    limit: int = 20,
    user: User = Depends(get_current_user),
    db: MongoSession = Depends(get_db),
):
    """Latest EXPLAIN and EXPLAIN_BUNDLE documents for this user, newest first."""
    docs = (
        db.query(Document)
        .filter(Document.user_id == user.id, Document.doc_type.in_(["EXPLAIN", "EXPLAIN_BUNDLE"]))
        .order_by(Document.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "doc_id": d.id,
            "label": d.extracted_json.get("label", "Document"),
            "doc_type": d.doc_type,
            "doc_type_guess": d.extracted_json.get("analysis", {}).get("doc_type_guess", "Comparison" if d.doc_type == "EXPLAIN_BUNDLE" else ""),
            "created_at": d.created_at.isoformat() if d.created_at else "",
        }
        for d in docs
    ]


@router.get("/{doc_id}")
def get_explain_doc(
    doc_id: str,
    user: User = Depends(get_current_user),
    db: MongoSession = Depends(get_db),
):
    """Retrieve full analysis and comparison details for a document or bundle."""
    doc = db.query(Document).filter(Document.id == doc_id, Document.user_id == user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    if doc.doc_type == "EXPLAIN_BUNDLE":
        return {
            "bundle_id": doc.id,
            "label": doc.extracted_json.get("label"),
            "documents": doc.extracted_json.get("documents", []),
            "comparison": doc.extracted_json.get("comparison", {}),
        }

    return {
        "doc_id": doc.id,
        "label": doc.extracted_json.get("label"),
        "analysis": doc.extracted_json.get("analysis"),
    }


@router.post("/{doc_id}/ask")
async def ask_followup(
    doc_id: str,
    payload: dict,
    user: User = Depends(get_current_user),
    db: MongoSession = Depends(get_db),
):
    """Ask a follow-up question grounded in a single document OR multi-doc bundle."""
    question = str(payload.get("question", "")).strip()[:1000]
    if not question:
        raise HTTPException(status_code=400, detail="Provide a question.")

    doc = db.query(Document).filter(Document.id == doc_id, Document.user_id == user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    if doc.doc_type == "EXPLAIN_BUNDLE":
        context = {
            "bundle_label": doc.extracted_json.get("label"),
            "documents": doc.extracted_json.get("documents", []),
            "comparison": doc.extracted_json.get("comparison", {}),
        }
    else:
        context = doc.extracted_json.get("analysis", {})

    answer = await gemini_service.explain_followup(question, context)

    # Save the Q&A as a Calculation so it's persisted and retrievable
    calc = Calculation(
        case_id=doc_id,          # ponytail: repurpose case_id as doc_id/bundle_id reference
        kind="explain_chat",
        input_json={"question": question, "user_id": user.id},
        output_json={"answer": answer},
    )
    db.add(calc)
    db.commit()

    return {"answer": answer}
    db.add(calc)
    db.commit()

    return {"answer": answer}


@router.get("/{doc_id}/chats")
def get_chats(
    doc_id: str,
    user: User = Depends(get_current_user),
    db: MongoSession = Depends(get_db),
):
    """All saved Q&A turns for a given explained document."""
    # Verify ownership
    doc = db.query(Document).filter(Document.id == doc_id, Document.user_id == user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    calcs = (
        db.query(Calculation)
        .filter(Calculation.case_id == doc_id, Calculation.kind == "explain_chat")
        .order_by(Calculation.created_at.asc())
        .all()
    )
    return [
        {
            "question": c.input_json.get("question", ""),
            "answer": c.output_json.get("answer", ""),
            "created_at": c.created_at.isoformat() if c.created_at else "",
        }
        for c in calcs
    ]
