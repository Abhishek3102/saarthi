"""LLM service via the Vercel AI Gateway (OpenAI-compatible endpoint).

The LLM only READS, EXPLAINS and DRAFTS. All arithmetic happens in
app.core.rules_engine. Every extraction field must carry a page reference and
verbatim snippet; if the model cannot ground a field it returns null and the
UI asks the user to confirm manually.

If no AI Gateway key is available the service degrades gracefully: callers
receive None and the API falls back to sample-document extraction (the
blueprint's "safety net" so the demo survives a network failure).
"""
from __future__ import annotations

import json
import os

import httpx

from app.core.config import settings

TIMEOUT_SECONDS = 45


def _api_key() -> str:
    return os.getenv("AI_GATEWAY_API_KEY", "")


def gateway_available() -> bool:
    return bool(_api_key())


async def _chat_json(system: str, user: str, schema: dict) -> dict | None:
    """Call the gateway with a strict JSON response format. None on failure."""
    key = _api_key()
    if not key:
        return None
    body = {
        "model": settings.AI_MODEL,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "response_format": {
            "type": "json_schema",
            "json_schema": {"name": "raahat_extraction", "strict": True, "schema": schema},
        },
    }
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            resp = await client.post(
                f"{settings.AI_GATEWAY_BASE_URL}/chat/completions",
                headers={"Authorization": f"Bearer {key}"},
                json=body,
            )
            resp.raise_for_status()
            data = resp.json()
            content = data["choices"][0]["message"]["content"]
            return json.loads(content)
    except Exception:
        return None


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
    "You are Raahat's document reader for Indian health insurance. Extract ONLY what the "
    "document actually says. Every field must include the page number and a verbatim snippet "
    "as evidence. If a field is not stated, return null for it — never guess. Do not compute "
    "any amounts; extraction only."
)

BILL_SYSTEM = (
    "You are Raahat's medical bill reader. Classify each line item into the allowed categories. "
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
    key = _api_key()
    if not key:
        return None
    body = {
        "model": settings.AI_MODEL,
        "messages": [
            {"role": "system", "content": APPEAL_SYSTEM},
            {"role": "user", "content": user},
        ],
    }
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            resp = await client.post(
                f"{settings.AI_GATEWAY_BASE_URL}/chat/completions",
                headers={"Authorization": f"Bearer {key}"},
                json=body,
            )
            resp.raise_for_status()
            return resp.json()["choices"][0]["message"]["content"]
    except Exception:
        return None


SAATHI_SYSTEM = (
    "You are Raahat Saathi, a warm, plain-speaking money companion for families in a hospital "
    "crisis. Answer ONLY from the case data provided as JSON. Show rupee figures exactly as "
    "given — never calculate. If the answer is not in the data, say so and suggest the next "
    "Raahat step. Reply in the user's language (Hindi in Devanagari or English as asked)."
)


async def saathi_reply(question: str, case_context: dict) -> str | None:
    user = f"CASE DATA:\n{json.dumps(case_context, ensure_ascii=False, default=str)}\n\nQUESTION: {question}"
    key = _api_key()
    if not key:
        return None
    body = {
        "model": settings.AI_MODEL,
        "messages": [
            {"role": "system", "content": SAATHI_SYSTEM},
            {"role": "user", "content": user},
        ],
    }
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            resp = await client.post(
                f"{settings.AI_GATEWAY_BASE_URL}/chat/completions",
                headers={"Authorization": f"Bearer {key}"},
                json=body,
            )
            resp.raise_for_status()
            return resp.json()["choices"][0]["message"]["content"]
    except Exception:
        return None
