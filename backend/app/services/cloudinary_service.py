"""Optional Cloudinary storage for uploaded documents.

Credentials are user-managed via CLOUDINARY_* environment variables. When they
are absent the upload endpoint still works: the file is OCR'd in memory and
only the extracted text is kept — the original never leaves the server.
"""
from __future__ import annotations

import os


def configured() -> bool:
    return bool(
        os.getenv("CLOUDINARY_CLOUD_NAME")
        and os.getenv("CLOUDINARY_API_KEY")
        and os.getenv("CLOUDINARY_API_SECRET")
    )


def upload_file(data: bytes, filename: str, resource_type: str = "image") -> dict | None:
    """Upload raw bytes to Cloudinary. Returns metadata or None on any failure."""
    if not configured():
        return None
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
        data_uri = f"data:application/octet-stream;base64,{base64.b64encode(data).decode()}"
        result = uploader.upload(
            data_uri,
            public_id=f"saarthi/documents/{filename.rsplit('.', 1)[0]}"[:120],
            resource_type=resource_type,
            overwrite=False,
        )
        return {
            "public_id": result.get("public_id", ""),
            "secure_url": result.get("secure_url", ""),
            "bytes": result.get("bytes", len(data)),
            "format": result.get("format", ""),
        }
    except Exception:
        return None
