"""LLM service via Google's Gemini Developer API.

The LLM only READS, EXPLAINS and DRAFTS. All arithmetic happens in
app.core.rules_engine. Every extraction field must carry a page reference and
verbatim snippet; if the model cannot ground a field it returns null and the
UI asks the user to confirm manually.

If no Gemini API key is available the service degrades gracefully: callers
receive None and the API falls back to sample-document extraction (the
blueprint's "safety net" so the demo survives a network failure).
"""
from __future__ import annotations

import json
import os

from google import genai
from google.genai import types

from app.core.config import settings

TIMEOUT_SECONDS = 45


def _api_key() -> str:
    return os.getenv("GEMINI_API_KEY", "")


def gateway_available() -> bool:
    return bool(_api_key())


def _gemini_schema(schema: dict) -> dict:
    if isinstance(schema, list):
        return [_gemini_schema(value) for value in schema]
    if not isinstance(schema, dict):
        return schema
    converted = {key: _gemini_schema(value) for key, value in schema.items()}
    schema_type = converted.get("type")
    if isinstance(schema_type, list) and "null" in schema_type:
        converted["type"] = next(value for value in schema_type if value != "null")
        converted["nullable"] = True
    return converted


async def _chat_json(system: str, user: str, schema: dict) -> dict | None:
    """Call Gemini with a strict JSON response schema. None on failure."""
    key = _api_key()
    if not key:
        return None
    client = None
    try:
        client = genai.Client(api_key=key, http_options=types.HttpOptions(timeout=TIMEOUT_SECONDS * 1000))
        response = await client.aio.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=user,
            config=types.GenerateContentConfig(
                system_instruction=system,
                response_mime_type="application/json",
                response_schema=_gemini_schema(schema),
            ),
        )
        return json.loads(response.text) if response.text else None
    except Exception:
        return None
    finally:
        if client is not None:
            await client.aio.aclose()


async def _chat_text(system: str, user: str) -> str | None:
    key = _api_key()
    if not key:
        return None
    client = None
    try:
        client = genai.Client(api_key=key, http_options=types.HttpOptions(timeout=TIMEOUT_SECONDS * 1000))
        response = await client.aio.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=user,
            config=types.GenerateContentConfig(system_instruction=system),
        )
        return response.text
    except Exception:
        return None
    finally:
        if client is not None:
            await client.aio.aclose()


POLICY_SCHEMA = {
    "type": "object",
    "properties": {
        "sum_insured": {"type": ["number", "null"]},
        "room_rent_limit_per_day": {"type": ["number", "null"]},
        "icu_limit_per_day": {"type": ["number", "null"]},
        "copay_percent": {"type": ["number", "null"]},
        "proportionate_deduction": {"type": ["boolean", "null"]},
        "waiting_periods": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "condition": {"type": "string"},
                    "ends_on": {"type": "string"},
                },
                "required": ["condition", "ends_on"],
            },
        },
        "sub_limits": {"type": "array", "items": {"type": "object"}},
        "insurer_name": {"type": ["string", "null"]},
        "policy_name": {"type": ["string", "null"]},
        "evidence": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "field": {"type": "string"},
                    "page": {"type": ["integer", "null"]},
                    "verbatim_snippet": {"type": "string"},
                },
                "required": ["field", "page", "verbatim_snippet"],
            },
        },
        "confidence": {"type": ["number", "null"]},
    },
    "required": ["sum_insured", "room_rent_limit_per_day", "copay_percent",
                 "proportionate_deduction", "waiting_periods", "evidence"],
}

BILL_SCHEMA = {
    "type": "object",
    "properties": {
        "hospital_name": {"type": ["string", "null"]},
        "patient_name": {"type": ["string", "null"]},
        "room_rent_per_day": {"type": ["number", "null"]},
        "stay_days": {"type": ["integer", "null"]},
        "line_items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "category": {"type": "string",
                                 "description": "one of: room, surgery, surgeon, ot, nursing, consultation, medicines, implants, devices, diagnostics, non_payable, other"},
                    "description": {"type": "string"},
                    "amount": {"type": "number"},
                    "quantity": {"type": "number"},
                    "page": {"type": ["integer", "null"]},
                },
                "required": ["category", "description", "amount", "quantity", "page"],
            },
        },
        "deductions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "label": {"type": "string"},
                    "category": {"type": "string"},
                    "amount": {"type": "number"},
                    "insurer_note": {"type": "string"},
                },
                "required": ["label", "category", "amount", "insurer_note"],
            },
        },
        "confidence": {"type": ["number", "null"]},
    },
    "required": ["line_items", "deductions"],
}


EXTRACT_SYSTEM = (
    "You are Saarthi's document reader for Indian health insurance. Extract ONLY what the "
    "document actually says. Every field must include the page number and a verbatim snippet "
    "as evidence. If a field is not stated, return null for it — never guess. Do not compute "
    "any amounts; extraction only."
)

BILL_SYSTEM = (
    "You are Saarthi's medical bill reader. Classify each line item into the allowed categories. "
    "Copy amounts exactly as printed. List insurer deductions exactly as stated with their note. "
    "Do not compute totals; extraction only."
)


async def extract_policy(redacted_text: str) -> dict | None:
    return await _chat_json(EXTRACT_SYSTEM, redacted_text[: settings.MAX_UPLOAD_CHARS], POLICY_SCHEMA)


async def extract_bill(redacted_text: str) -> dict | None:
    return await _chat_json(BILL_SYSTEM, redacted_text[: settings.MAX_UPLOAD_CHARS], BILL_SCHEMA)


APPEAL_SYSTEM = (
    "You draft formal insurance grievance letters for Indian policyholders. Use ONLY the facts, "
    "clause references and amounts provided. Quote the exact bill line numbers, policy clause "
    "page numbers and the IRDAI circulars given. Firm, respectful, factual. Never invent amounts."
)


async def draft_appeal(context: dict) -> str | None:
    user = json.dumps(context, ensure_ascii=False, default=str)
    return await _chat_text(APPEAL_SYSTEM, user)


SAATHI_SYSTEM = (
    "You are Saarthi, a warm, plain-speaking money companion for families in a hospital "
    "crisis. Answer ONLY from the case data provided as JSON. Show rupee figures exactly as "
    "given — never calculate. If the answer is not in the data, say so and suggest the next "
    "Saarthi step. Reply in the user's language (Hindi in Devanagari or English as asked)."
)


async def saathi_reply(question: str, case_context: dict) -> str | None:
    user = f"CASE DATA:\n{json.dumps(case_context, ensure_ascii=False, default=str)}\n\nQUESTION: {question}"
    return await _chat_text(SAATHI_SYSTEM, user)


# ---------------------------------------------------------------------------
# Intent classifier — maps a user question to a structured action the UI executes
# ---------------------------------------------------------------------------

_INTENT_SYSTEM = (
    "You are a router for the Saarthi hospital-finance app. Given a user question, "
    "return a JSON object with these fields:\n"
    "  type: 'navigate' | 'summarise' | 'none'\n"
    "  href: string (required when type=navigate, one of: '/', '/sos', '/radar', '/vault', '/privacy', "
    "  '/case/{case_id}/estimate', '/case/{case_id}/audit', '/case/{case_id}/hospital', '/case/{case_id}/upload')\n"
    "  reason: string (one-line explanation, max 60 chars)\n\n"
    "Rules:\n"
    "- 'navigate' when the user clearly wants to GO TO a page or run a tool (estimate, audit, gap, timer, SOS, vault, radar, privacy, upload).\n"
    "- 'summarise' when the user wants a text summary of numbers already in context.\n"
    "- 'none' for anything else (questions, explanations, advice).\n"
    "- Never navigate to pages not in the list above.\n"
    "- If the question is ambiguous, return type=none."
)

_INTENT_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"type": "string", "enum": ["navigate", "summarise", "none"]},
        "href": {"type": ["string", "null"]},
        "reason": {"type": "string"},
    },
    "required": ["type", "reason"],
}


async def saathi_intent(question: str, case_id: str) -> dict:
    """Classify the user question as an agentic intent. Always returns a dict."""
    if not question.strip():
        return {"type": "none", "reason": "empty question"}
    q_with_id = question.replace("{case_id}", case_id) if case_id else question
    prompt = f"CASE_ID: {case_id or 'unknown'}\nQUESTION: {q_with_id}"
    result = await _chat_json(_INTENT_SYSTEM, prompt, _INTENT_SCHEMA)
    if not result or result.get("type") not in ("navigate", "summarise", "none"):
        return {"type": "none", "reason": "classifier unavailable"}
    # Inject case_id into href templates
    if result.get("href") and case_id:
        result["href"] = result["href"].replace("{case_id}", case_id)
    return result

OCR_SYSTEM = (
    "You are an OCR engine for Indian hospital and insurance documents. Transcribe "
    "EVERY piece of text in the document verbatim, in the original reading order. "
    "When the document shows a label with a value, output it as 'Label: value' "
    "(e.g. 'Patient Name: Sunita Sharma', 'GRAND TOTAL: Rs 1,66,000'). Keep names, "
    "amounts, dates, IDs and phone numbers exactly as printed. Do not summarise, "
    "translate, calculate, or invent anything that is not visible."
)


async def ocr_image(data: bytes, mime_type: str) -> str | None:
    """Transcribe a document photo to text. None on failure."""
    key = _api_key()
    if not key:
        return None
    client = None
    try:
        client = genai.Client(api_key=key, http_options=types.HttpOptions(timeout=TIMEOUT_SECONDS * 1000))
        response = await client.aio.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=[
                types.Part.from_text(text="Transcribe all text from this document image."),
                types.Part.from_bytes(data=data, mime_type=mime_type),
            ],
            config=types.GenerateContentConfig(system_instruction=OCR_SYSTEM),
        )
        return response.text or None
    except Exception:
        return None
    finally:
        if client is not None:
            await client.aio.aclose()
