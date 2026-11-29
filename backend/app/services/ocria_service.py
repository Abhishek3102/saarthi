"""OCRia-nano-1 — local CPU OCR via LiteParse. No credentials, no external API calls.

Main OCR engine for all uploaded documents (PDFs and images). The 8.1M-parameter
model pipeline (detector, script router, recognizers, LayoutNet) is pre-cached
locally in `backend/.models` and kept preloaded in memory for sub-100ms warm OCR.
"""
from __future__ import annotations

import asyncio
import os
import tempfile
import threading
from pathlib import Path

MODEL = "ocria-nano"

# Point LiteParse to local cached models directory
_BACKEND_DIR = Path(__file__).resolve().parents[2]
_LOCAL_MODELS_DIR = _BACKEND_DIR / ".models"
if _LOCAL_MODELS_DIR.exists():
    os.environ["LITEPARSE_MODEL_DIR"] = str(_LOCAL_MODELS_DIR)

_init_lock = threading.Lock()
_cached_parser = None


def _get_parser():
    """Singleton cached LiteParse engine preloaded with OCRia-nano model."""
    global _cached_parser
    if _cached_parser is not None:
        return _cached_parser
    with _init_lock:
        if _cached_parser is not None:
            return _cached_parser
        try:
            from liteparse import LiteParse
            # Ensure environment variable is set
            if _LOCAL_MODELS_DIR.exists():
                os.environ["LITEPARSE_MODEL_DIR"] = str(_LOCAL_MODELS_DIR)
            _cached_parser = LiteParse(ocr_backend=MODEL, output_format="text")
            return _cached_parser
        except Exception:
            return None


def available() -> bool:
    try:
        import liteparse  # noqa: F401
        return True
    except Exception:
        return False


def parse_document(data: bytes, mime_type: str) -> str | None:
    """Run OCRia-nano-1 over a PDF or image using the in-memory cached model.
    
    Returns extracted text, or None on failure.
    """
    if not available():
        return None
    parser = _get_parser()
    if parser is None:
        return None

    suffix = ".pdf" if "pdf" in (mime_type or "").lower() else ".png"
    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as fh:
            fh.write(data)
            path = fh.name
        try:
            result = parser.parse(path)
            return (result.text or "").strip()
        finally:
            try:
                os.unlink(path)
            except OSError:
                pass
    except Exception:
        return None


async def parse_document_async(data: bytes, mime_type: str) -> str | None:
    return await asyncio.to_thread(parse_document, data, mime_type)
