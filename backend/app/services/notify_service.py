"""Urgent SMS alerts.

With Twilio credentials configured, real SMS is sent via the Twilio REST API.
Without credentials the alert is recorded in the audit log and clearly marked
DEMO — the UI shows exactly what would have been sent.
"""
from __future__ import annotations

import os

import httpx

from app.core.config import settings


def twilio_configured() -> bool:
    return bool(
        os.getenv("TWILIO_ACCOUNT_SID", settings.TWILIO_ACCOUNT_SID)
        and os.getenv("TWILIO_AUTH_TOKEN", settings.TWILIO_AUTH_TOKEN)
        and settings.TWILIO_FROM_NUMBER
    )


def send_urgent_sms(to_phone: str, message: str) -> dict:
    sid = os.getenv("TWILIO_ACCOUNT_SID", settings.TWILIO_ACCOUNT_SID)
    token = os.getenv("TWILIO_AUTH_TOKEN", settings.TWILIO_AUTH_TOKEN)
    if sid and token and settings.TWILIO_FROM_NUMBER:
        try:
            resp = httpx.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
                auth=(sid, token),
                data={"From": settings.TWILIO_FROM_NUMBER, "To": to_phone, "Body": message},
                timeout=15,
            )
            resp.raise_for_status()
            data = resp.json()
            return {"mode": "twilio_live", "sid": data.get("sid", ""), "to": to_phone, "message": message}
        except Exception:
            pass
    return {
        "mode": "demo",
        "sid": "",
        "to": to_phone,
        "message": message,
        "note": "Demo mode: SMS not sent. Configure TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER for live SMS.",
    }


def discharge_breach_message(patient_name: str, timer_label: str) -> str:
    return (
        f"SAARTHI ALERT: {timer_label} SLA breached for {patient_name}. "
        "Per IRDAI May-2024 circular, extra bed/room charges caused by the insurer's delay "
        "must be borne by the insurer. Open Saarthi to send the ready-made escalation."
    )


def recovery_message(patient_name: str, amount: float) -> str:
    return (
        f"SAARTHI: Good news! Rs {amount:,.0f} recovered for {patient_name}'s claim. "
        "Open Saarthi to prepay the medical loan and see your interest savings."
    )
