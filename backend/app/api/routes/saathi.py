"""Saarthi: grounded Q&A + agentic action routing over the user's own case data.

The assistant answers ONLY from case data fetched server-side. It never
computes amounts; the rules engine already produced every number it quotes.
Agentic actions (navigate, summarise) are classified by a lightweight intent
router and returned as a structured `action` field for the UI to execute.
"""
from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile
from app.db.database import MongoSession

from app.api.deps import get_case_owned, get_current_user
from app.core.config import settings
from app.db.database import get_db
from app.db.models import Calculation, Document, User
from app.services import elevenlabs_service, gemini_service

router = APIRouter(prefix="/saathi", tags=["saathi"])


def _case_context(db: MongoSession, case_id: str, user: User) -> dict:
    case = get_case_owned(case_id, user, db)
    docs = db.query(Document).filter(Document.case_id == case.id).all()
    calcs = db.query(Calculation).filter(Calculation.case_id == case.id).order_by(Calculation.created_at).all()

    # Include bill line_items and deductions so Saathi can quote them verbatim
    bill_doc = next((d for d in docs if d.doc_type in ("BILL", "ESTIMATE")), None)
    bill_data = bill_doc.extracted_json if bill_doc else {}

    return {
        "patient": case.patient_name,
        "hospital": case.hospital_name,
        "stage": case.stage,
        "policy_terms": next((d.extracted_json for d in docs if d.doc_type == "POLICY"), None),
        "line_items": bill_data.get("line_items", []),
        "deductions": bill_data.get("deductions", []),
        "calculations": [
            {"kind": c.kind, "result": {k: v for k, v in c.output_json.items() if k != "schedule"}}
            for c in calcs
        ],
    }


@router.post("/ask")
async def ask(payload: dict, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    question = str(payload.get("question", ""))[:1000]
    case_id = str(payload.get("case_id", ""))
    if not question:
        return {"reply": "Please ask a question.", "mode": "error", "action": {"type": "none", "reason": ""}}
    if not case_id:
        return {
            "reply": "Open a case first so I can see your numbers.",
            "mode": "no_case",
            "action": {"type": "none", "reason": "no case"},
        }

    context = _case_context(db, case_id, user)

    # Run reply + intent classification in parallel for speed
    reply_task = asyncio.create_task(gemini_service.saathi_reply(question, context))
    intent_task = asyncio.create_task(gemini_service.saathi_intent(question, case_id))
    reply_text, intent = await asyncio.gather(reply_task, intent_task)

    if reply_text:
        return {"reply": reply_text, "mode": "live_gateway", "action": intent}

    # Offline fallback: quote the latest engine numbers verbatim.
    latest = context["calculations"][-1]["result"] if context["calculations"] else {}
    summary = ", ".join(f"{k}: {v}" for k, v in latest.items() if isinstance(v, (int, float)))
    return {
        "reply": (
            f"(Offline mode) Here are your latest verified numbers: {summary or 'no calculations yet'}. "
            "Ask again once the AI service is reachable for a full explanation."
        ),
        "mode": "offline_fallback",
        "action": intent,
    }


@router.get("/voice-status")
def voice_status(user: User = Depends(get_current_user)):
    """Lets the UI show or hide the mic and speaker controls."""
    return {
        "available": elevenlabs_service.available(),
        "tts_model": settings.ELEVENLABS_TTS_MODEL,
    }


@router.post("/speak")
async def speak(payload: dict, user: User = Depends(get_current_user)):
    """Multilingual TTS for a Saathi answer (or any short explanation)."""
    text = str(payload.get("text", "")).strip()
    if not text:
        raise HTTPException(status_code=400, detail="Nothing to speak.")
    if not elevenlabs_service.available():
        raise HTTPException(status_code=503, detail="Voice is not configured.")
    audio = await elevenlabs_service.synthesize(text)
    if audio is None:
        raise HTTPException(status_code=502, detail="Speech generation failed. Try again.")
    return Response(
        content=audio,
        media_type="audio/mpeg",
        headers={"Cache-Control": "private, max-age=86400"},
    )


@router.post("/listen")
async def listen(
    file: UploadFile,
    user: User = Depends(get_current_user),
):
    """Ask-by-voice: transcribe a recorded question via ElevenLabs Scribe."""
    if not elevenlabs_service.available():
        raise HTTPException(status_code=503, detail="Voice is not configured.")
    audio = await file.read()
    if len(audio) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Recording too long (max 10 MB).")
    result = await elevenlabs_service.transcribe(
        audio, file.filename or "question.webm", file.content_type or "audio/webm"
    )
    if result is None:
        raise HTTPException(status_code=502, detail="Could not hear that. Try again.")
    if not result["text"]:
        raise HTTPException(status_code=422, detail="No speech detected in the recording.")
    return result
