"""Optional Cloudinary storage for uploaded documents.

Credentials are user-managed via CLOUDINARY_* environment variables. When they
are absent the upload endpoint still works: the file is OCR'd in memory and
only the extracted text is kept — the original never leaves the server.
"""
from __future__ import annotations

import logging
import os
import time

logger = logging.getLogger("saarthi.cloudinary")


def configured() -> bool:
    return bool(
        os.getenv("CLOUDINARY_CLOUD_NAME")
        and os.getenv("CLOUDINARY_API_KEY")
        and os.getenv("CLOUDINARY_API_SECRET")
    )


def upload_file(
    data: bytes,
    filename: str,
    resource_type: str = "image",
    mime_type: str = "application/octet-stream",
    unique_key: str = "",
) -> dict:
    """Upload raw bytes to Cloudinary.

    Returns {"ok": True, ...metadata} on success or {"ok": False, "error": "..."}
    on failure — the error is also logged so failed uploads are diagnosable.
    """
    if not configured():
        return {"ok": False, "error": "not_configured"}
    try:
        import base64

        import cloudinary
        import cloudinary.uploader as uploader

        cloudinary.config(
            cloud_name=os.getenv("CLOUDINARY_CLOUD_NAME"),
            api_key=os.getenv("CLOUDINARY_API_KEY"),
            api_secret=os.getenv("CLOUDINARY_API_SECRET"),
            secure=True,
        )
        stem = filename.rsplit(".", 1)[0] or "document"
        # Unique per upload: same-named files from different cases/users must
        # never collide into one stored asset.
        public_id = f"saarthi/documents/{unique_key}-{stem}-{int(time.time())}"[:140]
        data_uri = f"data:{mime_type or 'application/octet-stream'};base64,{base64.b64encode(data).decode()}"
        result = uploader.upload(
            data_uri,
            public_id=public_id,
            resource_type=resource_type,
            overwrite=False,
        )
        return {
            "ok": True,
            "public_id": result.get("public_id", ""),
            "secure_url": result.get("secure_url", ""),
            "bytes": result.get("bytes", len(data)),
            "format": result.get("format", ""),
        }
    except Exception as exc:
        logger.warning("Cloudinary upload failed for %s: %s", filename, exc)
        return {"ok": False, "error": str(exc)[:200] or type(exc).__name__}
