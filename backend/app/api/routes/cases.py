"""Cases and documents: upload -> Privacy Shield -> AI extraction -> anchor."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from app.api.deps import get_case_owned, get_current_user
from app.core.blockchain import anchor_hash
from app.core.config import settings
from app.core.privacy import consent_anchor_hash, mask_text, sha256_hex
from app.db.database import MongoSession, get_db
from app.db.models import Case, ConsentGrant, Document, PrivacyAuditLog, User
from app.schemas.schemas import CaseIn, DocumentIn, TimerIn
from app.services import cloudinary_service, document_ai_service, gemini_service, ocria_service
from app.services.sample_docs import fallback_extraction
from app.services.notify_service import discharge_breach_message, send_urgent_sms

router = APIRouter(prefix="/cases", tags=["cases"])


@router.get("")
def list_cases(user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    cases = db.query(Case).filter(Case.user_id == user.id).order_by(Case.created_at.desc()).all()
    return [
        {
            "id": c.id, "patient_name": c.patient_name, "hospital_name": c.hospital_name,
            "diagnosis": c.diagnosis, "entry_mode": c.entry_mode, "stage": c.stage,
            "status": c.status, "timestamps": c.timestamps_json,
        }
        for c in cases
    ]


@router.post("", status_code=201)
def create_case(payload: CaseIn, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    case = Case(user_id=user.id, **payload.model_dump())
    db.add(case)
    db.commit()
    db.refresh(case)
    return {"id": case.id, "stage": case.stage}


@router.get("/{case_id}")
def get_case(case_id: str, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    case = get_case_owned(case_id, user, db)
    docs = db.query(Document).filter(Document.case_id == case.id).all()
    return {
        "id": case.id, "patient_name": case.patient_name, "hospital_name": case.hospital_name,
        "diagnosis": case.diagnosis, "entry_mode": case.entry_mode, "stage": case.stage,
        "status": case.status, "timestamps": case.timestamps_json,
        "documents": [
            {"id": d.id, "doc_type": d.doc_type, "masked_fields": d.masked_fields,
             "doc_sha256": d.doc_sha256, "sepolia_tx_hash": d.sepolia_tx_hash,
             "extracted": d.extracted_json, "created_at": d.created_at.isoformat()}
            for d in docs
        ],
    }


@router.delete("/{case_id}")
def delete_case(case_id: str, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    case = get_case_owned(case_id, user, db)
    db.delete(case)
    db.commit()
    return {"ok": True}


@router.post("/{case_id}/documents")
async def upload_document(
    case_id: str, payload: DocumentIn,
    user: User = Depends(get_current_user), db: MongoSession = Depends(get_db),
):
    case = get_case_owned(case_id, user, db)

    # 1. Purpose-based consent is recorded before any processing
    consent = ConsentGrant(user_id=user.id, purpose=payload.consent_purpose, granted=True)
    db.add(consent)
    consent_ts = datetime.now(timezone.utc).isoformat()

    # 2. Privacy Shield: mask PII BEFORE anything leaves the vault
    keep = set(payload.keep_fields)
    redacted, spans = mask_text(payload.text, keep_fields=keep)
    masked_fields = [
        {"field_type": s.field_type, "label": s.label, "preview": s.original_preview, "masked_token": s.masked_token}
        for s in spans
    ]
    # Fields the user explicitly marked as confidential in the review editor.
    # Their values were already replaced with [MASKED] tokens client-side;
    # recording them here keeps the audit trail honest.
    for label in payload.user_masked_fields[:60]:
        masked_fields.append({
            "field_type": "user_masked", "label": str(label)[:80],
            "preview": "[hidden by you]", "masked_token": "[MASKED]",
        })

    # 3. AI extraction on the REDACTED text only (falls back to sample extraction offline)
    if payload.doc_type == "POLICY":
        extracted = await gemini_service.extract_policy(redacted) or fallback_extraction(payload.doc_type)
    else:
        extracted = await gemini_service.extract_bill(redacted) or fallback_extraction(payload.doc_type)

    # 4. Commitment hash anchored (Sepolia when configured, demo anchor otherwise)
    doc_sha = sha256_hex(redacted)
    commitment = consent_anchor_hash(redacted, consent_ts, [s.field_type for s in spans])
    anchor = anchor_hash(commitment, f"document:{payload.doc_type}")

    doc = Document(
        case_id=case.id,
        doc_type=payload.doc_type,
        redacted_text=redacted,
        masked_fields=masked_fields,
        extracted_json=extracted,
        doc_sha256=doc_sha,
        sepolia_tx_hash=anchor.get("tx_hash", ""),
    )
    db.add(doc)

    db.add(PrivacyAuditLog(
        user_id=user.id, case_id=case.id, action=f"document_upload:{payload.doc_type}",
        fields_shared=[s.field_type for s in spans],
        purpose=payload.consent_purpose, consent_timestamp=datetime.now(timezone.utc),
        prev_hash="", current_hash=commitment, sepolia_tx_hash=anchor.get("tx_hash", ""),
    ))

    if payload.doc_type == "POLICY":
        case.stage = "REDUCE"
    elif payload.doc_type in {"FINAL_BILL", "APPROVAL_LETTER"}:
        case.stage = "RECOVER"
    db.commit()
    db.refresh(doc)

    return {
        "id": doc.id, "doc_type": doc.doc_type, "masked_fields": masked_fields,
        "redacted_preview": redacted[:1200], "extracted": extracted,
        "doc_sha256": doc_sha, "anchor": anchor,
        "ai_mode": "live_gateway" if gemini_service.gateway_available() else "sample_fallback",
    }


ALLOWED_DOC_TYPES = {"POLICY", "ESTIMATE", "FINAL_BILL", "APPROVAL_LETTER"}
IMAGE_MIME_PREFIX = "image/"


def _parse_ocr_fields(text: str) -> list[dict]:
    """Split OCR text into editable 'Label: value' rows for the review editor."""
    fields: list[dict] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if ":" in line:
            label, _, value = line.partition(":")
            label, value = label.strip(), value.strip()
        else:
            label, value = line, ""
        fields.append({"label": label[:80] or line[:80], "value": value, "masked": False})
    return fields


@router.post("/{case_id}/documents/file")
async def upload_document_file(
    case_id: str,
    file: UploadFile = File(...),
    doc_type: str = Form(...),
    consent_purpose: str = Form("estimate-and-checks"),
    user: User = Depends(get_current_user),
    db: MongoSession = Depends(get_db),
):
    """Receive a real document file: store it (Cloudinary when configured),
    OCR it, and return the transcription as editable fields.

    Nothing is sent to the analysis AI here — the user reviews and masks
    fields first, then submits the redacted text via POST /documents.
    """
    case = get_case_owned(case_id, user, db)
    if doc_type not in ALLOWED_DOC_TYPES:
        raise HTTPException(status_code=422, detail="Invalid doc_type")

    data = await file.read()
    if len(data) > settings.MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 10 MB)")
    if not data:
        raise HTTPException(status_code=422, detail="Empty file")

    ctype = file.content_type or ""
    name = file.filename or "document"

    # 1. Store the original in the user's Cloudinary vault when configured.
    if cloudinary_service.configured():
        resource = "image" if ctype.startswith(IMAGE_MIME_PREFIX) else "raw"
        uploaded = cloudinary_service.upload_file(
            data, name, resource_type=resource, mime_type=ctype, unique_key=case_id[:8]
        )
        if uploaded.get("ok"):
            storage = {
                "stored": True, "provider": "cloudinary", "public_id": uploaded["public_id"],
                "secure_url": uploaded["secure_url"],
                "note": "Original stored securely in your Cloudinary vault.",
            }
        else:
            reason = uploaded.get("error", "unknown error")
            storage = {"stored": False, "note": f"Cloudinary upload failed ({reason}) — file was processed in memory only."}
    else:
        storage = {"stored": False, "note": "Cloud storage not configured — file was processed in memory only, original not kept."}

    # 2. OCR. Main engine: OCRia-nano-1 — a local CPU model (LiteParse), no
    #    credentials. Fallbacks: Google Document AI when explicitly configured,
    #    then the PDF text layer (pypdf) or the vision model for photos.
    is_image = ctype.startswith(IMAGE_MIME_PREFIX)
    is_pdf = ctype == "application/pdf" or name.lower().endswith(".pdf")
    is_text = ctype.startswith("text/") or name.lower().endswith((".txt", ".md"))
    if not (is_image or is_pdf or is_text):
        raise HTTPException(status_code=415, detail="Unsupported file type. Upload a photo (JPG/PNG/WebP), a PDF, or a text file.")

    ocr_text = ""
    fields: list[dict] | None = None
    ocr_engine = "fallback"
    if is_text:
        ocr_text = data.decode("utf-8", errors="replace")
        ocr_engine = "plain_text"
    else:
        ocria_text = await ocria_service.parse_document_async(data, ctype)
        if ocria_text and ocria_text.strip():
            ocr_text, ocr_engine = ocria_text, "ocria-nano"
        else:
            if document_ai_service.configured(doc_type):
                parsed = await document_ai_service.process_document(data, ctype, doc_type)
                if parsed:
                    ocr_text, fields, ocr_engine = parsed["text"], parsed["fields"], "document_ai"
            if fields is None and not ocr_text.strip():
                if is_image:
                    ocr_text = await gemini_service.ocr_image(data, ctype) or ""
                    ocr_engine = "gemini_vision"
                    if not ocr_text.strip():
                        raise HTTPException(status_code=502, detail="Could not read the image. Try a clearer photo, or paste the text instead.")
                else:
                    try:
                        from io import BytesIO

                        from pypdf import PdfReader

                        reader = PdfReader(BytesIO(data))
                        ocr_text = "\n".join((page.extract_text() or "") for page in reader.pages)
                    except Exception:
                        ocr_text = ""
                    if len(ocr_text.strip()) < 20:
                        try:
                            import re
                            matches = re.findall(rb"\((.*?)\)\s*Tj", data)
                            if matches:
                                ocr_text = "".join(m.decode("latin1", errors="ignore") for m in matches).strip()
                        except Exception:
                            pass
                    ocr_engine = "pdf_text_layer"
                    if len(ocr_text.strip()) < 20:
                        raise HTTPException(status_code=422, detail="This PDF has no readable text layer (it is a scan). Upload a photo of the pages or paste the text.")
    if fields is None:
        fields = _parse_ocr_fields(ocr_text)

    db.add(PrivacyAuditLog(
        user_id=user.id, case_id=case.id, action=f"file_upload:{doc_type}",
        fields_shared=[], purpose=consent_purpose,
        consent_timestamp=datetime.now(timezone.utc), prev_hash="", current_hash="",
    ))
    db.commit()

    return {
        "file_name": name, "content_type": ctype, "size_bytes": len(data),
        "storage": storage, "ocr_text": ocr_text, "ocr_engine": ocr_engine,
        "fields": fields,
        "ai_mode": "live_gateway" if gemini_service.gateway_available() else "sample_fallback",
    }


@router.get("/{case_id}/documents/{doc_id}")
def get_document(case_id: str, doc_id: str, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    case = get_case_owned(case_id, user, db)
    doc = db.get(Document, doc_id)
    if not doc or doc.case_id != case.id:
        raise HTTPException(status_code=404, detail="Document not found")
    return {
        "id": doc.id, "doc_type": doc.doc_type, "redacted_text": doc.redacted_text,
        "masked_fields": doc.masked_fields, "extracted": doc.extracted_json,
        "doc_sha256": doc.doc_sha256, "sepolia_tx_hash": doc.sepolia_tx_hash,
    }


@router.post("/{case_id}/timers")
def start_timer(case_id: str, payload: TimerIn, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    case = get_case_owned(case_id, user, db)
    ts = case.timestamps_json or {}
    key = "cashless_req" if payload.timer_type == "cashless_request" else "discharge_req"
    if ts.get(key):
        raise HTTPException(status_code=409, detail="Timer already started")
    ts[key] = datetime.now(timezone.utc).isoformat()
    case.timestamps_json = ts
    case.stage = "REDUCE"
    db.commit()
    return {"started": key, "started_at": ts[key]}


@router.post("/{case_id}/timers/{timer_type}/alert")
def trigger_alert(case_id: str, timer_type: str, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    """Send the escalation SMS (live Twilio when configured, demo otherwise)."""
    case = get_case_owned(case_id, user, db)
    rule_label = "Cashless pre-authorisation" if timer_type == "cashless_request" else "Discharge approval"
    msg = discharge_breach_message(case.patient_name, rule_label)
    result = send_urgent_sms(user.phone or "+910000000000", msg)
    db.add(PrivacyAuditLog(
        user_id=user.id, case_id=case.id, action=f"sla_alert:{timer_type}",
        fields_shared=[], purpose="urgent-escalation",
        consent_timestamp=datetime.now(timezone.utc), prev_hash="", current_hash="",
    ))
    db.commit()
    return result
