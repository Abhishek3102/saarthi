"""ElevenLabs voice service for Raahat Saathi.

Two capabilities, both credit-conscious:

- synthesize(): multilingual text-to-speech for Saathi answers. Results are
  cached on disk keyed by (voice, model, text) so replaying the same answer
  never spends credits twice.
- transcribe(): Scribe speech-to-text so families can ask by voice instead of
  typing — important for elderly users and Hindi speakers.

Without an API key every function degrades gracefully and the UI hides the
voice controls entirely.
"""
from __future__ import annotations

import hashlib
import logging

import httpx

from app.core.config import settings

logger = logging.getLogger("raahat.voice")

TIMEOUT_SECONDS = 60
_BASE = "https://api.elevenlabs.io/v1"
_TTS_CACHE_DIR = settings._DATA_DIR / "tts-cache"
_TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)


def available() -> bool:
    return bool(settings.ELEVENLABS_API_KEY)


def _headers() -> dict:
    return {"xi-api-key": settings.ELEVENLABS_API_KEY}


async def synthesize(text: str) -> bytes | None:
    """Speak `text` with the configured voice. Returns mp3 bytes or None.

    Disk-cached: identical (voice, model, text) requests are free.
    """
    if not available() or not text.strip():
        return None
    text = text.strip()[: settings.MAX_TTS_CHARS]

    key = hashlib.sha256(
        f"{settings.ELEVENLABS_VOICE_ID}|{settings.ELEVENLABS_TTS_MODEL}|{text}".encode()
    ).hexdigest()
    cache_path = _TTS_CACHE_DIR / f"{key}.mp3"
    if cache_path.exists() and cache_path.stat().st_size > 0:
        return cache_path.read_bytes()

    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            resp = await client.post(
                f"{_BASE}/text-to-speech/{settings.ELEVENLABS_VOICE_ID}",
                params={"output_format": "mp3_44100_128"},
                headers={**_headers(), "Content-Type": "application/json"},
                json={
                    "text": text,
                    "model_id": settings.ELEVENLABS_TTS_MODEL,
                    "voice_settings": {"stability": 0.5, "similarity_boost": 0.75},
                },
            )
            resp.raise_for_status()
            audio = resp.content
    except Exception as exc:  # noqa: BLE001 — voice must never break the chat
        logger.warning("[v0] ElevenLabs TTS failed: %s", exc)
        return None

    cache_path.write_bytes(audio)
    return audio


async def transcribe(audio: bytes, filename: str, content_type: str) -> dict | None:
    """Speech-to-text via Scribe. Returns {text, language_code} or None."""
    if not available() or not audio:
        return None
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
            resp = await client.post(
                f"{_BASE}/speech-to-text",
                headers=_headers(),
                files={"file": (filename, audio, content_type or "audio/webm")},
                data={"model_id": settings.ELEVENLABS_STT_MODEL},
            )
            resp.raise_for_status()
            data = resp.json()
            return {
                "text": (data.get("text") or "").strip(),
                "language_code": data.get("language_code"),
            }
    except Exception as exc:  # noqa: BLE001
        logger.warning("[v0] ElevenLabs STT failed: %s", exc)
        return None
