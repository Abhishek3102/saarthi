"""Google Document AI OCR with specialized pre-trained processors.

Document AI parsers (Invoice Parser, Bank Statement Parser, Identity Document
Parser, general OCR...) extract structured entities — not just raw text — so
the review form gets real field labels straight from the processor.

Configuration (all optional; when absent the API falls back to vision-model
OCR via gemini_service.ocr_image):

  GOOGLE_CLOUD_PROJECT            GCP project id (or taken from the service account)
  DOCUMENT_AI_LOCATION            processor region, e.g. "us" (default) or "eu"
  DOCUMENT_AI_PROCESSOR_ID        default/general processor for any document
  DOCUMENT_AI_INVOICE_PROCESSOR_ID  Invoice Parser — used for bills & estimates
  DOCUMENT_AI_OCR_PROCESSOR_ID    plain OCR processor — policies, letters
  DOCUMENT_AI_CREDENTIALS_JSON    full service-account JSON (inline)
  GOOGLE_APPLICATION_CREDENTIALS  path to service-account JSON file
"""
from __future__ import annotations

import asyncio
import base64
import json
import os

import httpx

from app.core.config import settings

TIMEOUT_SECONDS = 60
CLOUD_PLATFORM_SCOPE = "https://www.googleapis.com/auth/cloud-platform"

# doc_type -> env var holding that specialised processor's ID
PROCESSOR_ENV_BY_DOC_TYPE = {
    "FINAL_BILL": "DOCUMENT_AI_INVOICE_PROCESSOR_ID",
    "ESTIMATE": "DOCUMENT_AI_INVOICE_PROCESSOR_ID",
    "POLICY": "DOCUMENT_AI_OCR_PROCESSOR_ID",
    "APPROVAL_LETTER": "DOCUMENT_AI_OCR_PROCESSOR_ID",
}


def _credentials():
    """Load service-account credentials. Returns (credentials, project_id) or (None, None)."""
    inline = os.getenv("DOCUMENT_AI_CREDENTIALS_JSON", "")
    path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "")
    try:
        from google.oauth2 import service_account

        if inline:
            info = json.loads(inline)
            creds = service_account.Credentials.from_service_account_info(
                info, scopes=[CLOUD_PLATFORM_SCOPE]
            )
            return creds, os.getenv("GOOGLE_CLOUD_PROJECT", info.get("project_id", ""))
        if path:
            creds = service_account.Credentials.from_service_account_file(
                path, scopes=[CLOUD_PLATFORM_SCOPE]
            )
            with open(path) as fh:
                project = json.load(fh).get("project_id", "")
            return creds, os.getenv("GOOGLE_CLOUD_PROJECT", project)
    except Exception:
        return None, None
    return None, None


def _processor_id(doc_type: str) -> str:
    env_name = PROCESSOR_ENV_BY_DOC_TYPE.get(doc_type, "DOCUMENT_AI_OCR_PROCESSOR_ID")
    return os.getenv(env_name, "") or os.getenv("DOCUMENT_AI_PROCESSOR_ID", "")


def configured(doc_type: str = "") -> bool:
    _, project = _credentials()
    return bool(project and _processor_id(doc_type))


def _access_token(creds) -> str:
    if not creds.valid:
        from google.auth.transport.requests import Request

        creds.refresh(Request())
    return creds.token


def _entity_label(entity_type: str) -> str:
    return (entity_type or "field").replace("_", " ").strip().title()


async def process_document(data: bytes, mime_type: str, doc_type: str) -> dict | None:
    """Run the specialised processor. Returns {"text", "fields"} or None on any failure."""
    creds, project = _credentials()
    processor = _processor_id(doc_type)
    if not (creds and project and processor):
        return None

    location = os.getenv("DOCUMENT_AI_LOCATION", "us")
    url = (
        f"https://{location}-documentai.googleapis.com/v1/projects/{project}"
        f"/locations/{location}/processors/{processor}:process"
    )
    payload = {
        "rawDocument": {
            "content": base64.b64encode(data).decode(),
            "mimeType": mime_type,
        }
    }
    try:
        token = await asyncio.to_thread(_access_token, creds)
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            resp = await client.post(
                url,
                headers={"Authorization": f"Bearer {token}"},
                json=payload,
            )
            resp.raise_for_status()
            result = resp.json()
    except Exception:
        return None

    document = result.get("document", {})
    text = document.get("text", "")

    # Structured entities from the parser (Invoice Parser etc.)
    fields: list[dict] = []
    seen: set[str] = set()
    for entity in document.get("entities", []):
        value = (
            (entity.get("normalizedValue") or {}).get("text")
            or entity.get("mentionText")
            or ""
        ).strip()
        label = _entity_label(entity.get("type", ""))
        key = label.lower()
        if not value or key in seen:
            continue
        seen.add(key)
        fields.append({"label": label, "value": value, "masked": False})

    if not fields:
        # No parser entities — fall back to line-based field detection.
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

    return {"text": text, "fields": fields}
