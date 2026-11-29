"""Saarthi backend configuration.

Secrets are read from the environment. The JWT secret is auto-generated and
persisted to a local, git-ignored file on first boot so restarts keep existing
sessions valid without ever hard-coding a secret in source.
"""
from __future__ import annotations

import os
import secrets
from pathlib import Path

from dotenv import load_dotenv
from pydantic_settings import BaseSettings

_BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(_BACKEND_DIR / ".env")
_SECRET_FILE = _BACKEND_DIR / ".jwt_secret"


def _load_or_create_jwt_secret() -> str:
    env_value = os.getenv("JWT_SECRET_KEY")
    if env_value:
        return env_value
    if _SECRET_FILE.exists():
        return _SECRET_FILE.read_text().strip()
    generated = secrets.token_urlsafe(48)
    _SECRET_FILE.write_text(generated)
    try:
        _SECRET_FILE.chmod(0o600)
    except OSError:
        pass
    return generated


class Settings(BaseSettings):
    APP_NAME: str = "Saarthi API"
    VERSION: str = "1.0.0"
    ENVIRONMENT: str = os.getenv("SAARTHI_ENV", "development")

    # Security
    JWT_SECRET_KEY: str = _load_or_create_jwt_secret()
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24
    BCRYPT_ROUNDS: int = 12

    # Database (MongoDB Atlas; swappable via MONGODB_URI).
    # Same schema as before: one collection per former SQL table.
    MONGODB_URI: str = os.getenv("MONGODB_URI", "mongodb://localhost:27017")
    MONGODB_DB: str = os.getenv("MONGODB_DB", "saarthi")

    # Local scratch dir (TTS audio cache etc.), outside the Next.js tree so
    # writes never trigger the frontend dev server's file watcher.
    _DATA_DIR = Path.home() / ".saarthi-data"
    _DATA_DIR.mkdir(parents=True, exist_ok=True)

    # CORS: only the Saarthi frontend may call the API
    CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    # Google Gemini Developer API
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

    # Cloudinary (user-managed credentials). Optional: without them, uploaded
    # files are OCR'd in memory and the original is never stored anywhere.
    CLOUDINARY_CLOUD_NAME: str = os.getenv("CLOUDINARY_CLOUD_NAME", "")
    CLOUDINARY_API_KEY: str = os.getenv("CLOUDINARY_API_KEY", "")
    CLOUDINARY_API_SECRET: str = os.getenv("CLOUDINARY_API_SECRET", "")
    MAX_FILE_BYTES: int = 10 * 1024 * 1024

    # Blockchain anchoring (Ethereum Sepolia). Without a funded key the
    # service records verifiable local hashes and labels them as demo anchors.
    SEPOLIA_RPC_URL: str = os.getenv("SEPOLIA_RPC_URL", "")
    SEPOLIA_PRIVATE_KEY: str = os.getenv("SEPOLIA_PRIVATE_KEY", "")
    SEPOLIA_REGISTRY_ADDRESS: str = os.getenv("SEPOLIA_REGISTRY_ADDRESS", "")

    # SMS alerts (Twilio). Demo mode logs alerts when credentials are absent.
    TWILIO_ACCOUNT_SID: str = os.getenv("TWILIO_ACCOUNT_SID", "")
    TWILIO_AUTH_TOKEN: str = os.getenv("TWILIO_AUTH_TOKEN", "")
    TWILIO_FROM_NUMBER: str = os.getenv("TWILIO_FROM_NUMBER", "")

    # Voice (ElevenLabs). Multilingual TTS for Saathi answers and Scribe STT
    # for ask-by-voice. Without a key the UI hides voice controls.
    ELEVENLABS_API_KEY: str = os.getenv("ELEVENLABS_API_KEY", "")
    ELEVENLABS_VOICE_ID: str = os.getenv("ELEVENLABS_VOICE_ID", "21m00Tcm4TlvDq8ikWAM")
    ELEVENLABS_TTS_MODEL: str = "eleven_multilingual_v2"
    ELEVENLABS_STT_MODEL: str = "scribe_v1"
    MAX_TTS_CHARS: int = 2500  # guard the credit balance per request

    MAX_UPLOAD_CHARS: int = 200_000


settings = Settings()
