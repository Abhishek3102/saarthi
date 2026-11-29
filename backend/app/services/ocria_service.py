"""OCRia-nano-1 — local CPU OCR via LiteParse. No credentials, no API calls.

Main OCR engine for uploaded documents (PDFs and images). The 8.1M-parameter
model pipeline (detector, script router, recognizers, LayoutNet) runs entirely
on CPU; models are pulled once (~30 MB) into the LiteParse cache on first use.
"""
from __future__ import annotations

import asyncio
import os
import tempfile
import threading

MODEL = "ocria-nano"

_pull_lock = threading.Lock()
_pulled = False


def _ensure_models() -> bool:
    global _pulled
    if _pulled:
        return True
    with _pull_lock:
        if _pulled:
            return True
        try:
            from liteparse import models

            models.pull(MODEL)
            _pulled = True
            return True
        except Exception:
            return False


def available() -> bool:
    try:
        import liteparse  # noqa: F401

        return True
    except Exception:
        return False


def parse_document(data: bytes, mime_type: str) -> str | None:
    """Run OCRia-nano-1 over a PDF or image. Returns extracted text, or None on failure."""
    if not available() or not _ensure_models():
        return None
    suffix = ".pdf" if "pdf" in (mime_type or "") else ".png"
    try:
        from liteparse import LiteParse

        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as fh:
            fh.write(data)
            path = fh.name
        try:
            result = LiteParse(ocr_backend=MODEL, output_format="text").parse(path)
            return result.text or ""
        finally:
            os.unlink(path)
    except Exception:
        return None


async def parse_document_async(data: bytes, mime_type: str) -> str | None:
    return await asyncio.to_thread(parse_document, data, mime_type)
