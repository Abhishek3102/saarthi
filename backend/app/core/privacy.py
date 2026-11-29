"""Saarthi Privacy Shield.

Regex-based PII detection and masking. Text is scrubbed BEFORE any LLM call.
Every masking decision is returned so the UI can show a side-by-side preview
and the user can toggle fields.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass

PATTERNS: list[tuple[str, str, re.Pattern]] = [
    # (field_type, label, regex)
    ("aadhaar", "Aadhaar number", re.compile(r"\b\d{4}\s?\d{4}\s?\d{4}\b")),
    ("pan", "PAN card", re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")),
    ("phone", "Phone number", re.compile(r"(?:\+91[\-\s]?)?\b[6-9]\d{9}\b")),
    ("email", "Email address", re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b")),
    ("policy_no", "Policy number", re.compile(r"\b(?:POL|POLICY|PI)[\s/-]?[A-Z0-9]{6,14}\b", re.IGNORECASE)),
    ("patient_id", "Patient/Hospital ID", re.compile(r"\b(?:UHID|MRN|PATIENT\s*ID|IP\s*NO)[.:\s#]*[A-Z0-9\-]{4,12}\b", re.IGNORECASE)),
    ("card_no", "Card/e-card number", re.compile(r"\b\d{4}[\s-]\d{4}[\s-]\d{4}\b")),
    ("bank_account", "Bank account number", re.compile(r"\b\d{11,18}\b")),
    ("ifsc", "IFSC code", re.compile(r"\b[A-Z]{4}0[A-Z0-9]{6}\b")),
    ("dob", "Date of birth", re.compile(r"\b(?:DOB|D\.O\.B\.|Date of Birth)\b[:\s]*([\d/\-.]{6,10})", re.IGNORECASE)),
]

# Common Indian honorifics + given-name heuristic used only for masking
# preview; the user always sees and controls what is masked.
NAME_RE = re.compile(
    r"\b((?:Mr|Mrs|Ms|Dr|Shri|Smt|Srimati|Sriman)\.?\s+[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){0,2})\b"
)


@dataclass
class MaskedSpan:
    field_type: str
    label: str
    original_preview: str  # partially shown so the user can recognise it
    masked_token: str
    start: int
    end: int


def detect_pii(text: str) -> list[MaskedSpan]:
    spans: list[MaskedSpan] = []
    taken: list[tuple[int, int]] = []

    def overlaps(start: int, end: int) -> bool:
        return any(not (end <= s or start >= e) for s, e in taken)

    for field_type, label, regex in PATTERNS:
        for match in regex.finditer(text):
            if overlaps(match.start(), match.end()):
                continue
            value = match.group(0)
            if field_type == "dob" and match.lastindex:
                value = match.group(1)
                start = match.start(1)
                end = match.end(1)
            else:
                start, end = match.start(), match.end()
            if overlaps(start, end):
                continue
            preview = value[:3] + "..." + value[-2:] if len(value) > 7 else "..."
            spans.append(MaskedSpan(field_type, label, preview, f"[MASKED_{field_type.upper()}]", start, end))
            taken.append((start, end))

    for match in NAME_RE.finditer(text):
        if overlaps(match.start(1), match.end(1)):
            continue
        value = match.group(1)
        parts = value.split()
        preview = f"{parts[0]} {'...' if len(parts) > 1 else ''}{parts[-1][:2] if len(parts) > 1 else ''}".strip()
        spans.append(MaskedSpan("person_name", "Person name", preview, "[MASKED_NAME]", match.start(1), match.end(1)))
        taken.append((match.start(1), match.end(1)))

    spans.sort(key=lambda s: s.start)
    return spans


def mask_text(text: str, keep_fields: set[str] | None = None) -> tuple[str, list[MaskedSpan]]:
    """Return (masked_text, applied_spans). keep_fields lists field types the
    user explicitly chose to retain unmasked."""
    keep = keep_fields or set()
    spans = [s for s in detect_pii(text) if s.field_type not in keep]
    out = text
    for span in reversed(spans):
        out = out[: span.start] + span.masked_token + out[span.end :]
    return out, spans


def sha256_hex(data: str | bytes) -> str:
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def consent_anchor_hash(redacted_text: str, consent_timestamp_iso: str, shared_fields: list[str]) -> str:
    """Deterministic commitment hash: redacted doc + consent time + shared fields."""
    payload = "|".join([
        sha256_hex(redacted_text),
        consent_timestamp_iso,
        ",".join(sorted(shared_fields)),
    ])
    return sha256_hex(payload)
