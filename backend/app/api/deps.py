"""Shared dependencies: current-user resolution and auth rate limiting."""
from __future__ import annotations

import time
from collections import defaultdict, deque

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.database import get_db
from app.db.models import User

bearer_scheme = HTTPBearer(auto_error=False)
COOKIE_NAME = "raahat_token"


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    # Accept either an Authorization: Bearer header or the HttpOnly cookie
    # set at login (the browser client relies on the cookie).
    token = credentials.credentials if credentials else request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    user_id = decode_access_token(token)
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session")
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session")
    return user


# --- Simple in-memory sliding-window rate limiter for auth endpoints -------
_WINDOW_SECONDS = 60
_MAX_ATTEMPTS = 10
_attempts: dict[str, deque[float]] = defaultdict(deque)


def rate_limit_auth(request: Request) -> None:
    key = request.client.host if request.client else "unknown"
    now = time.monotonic()
    bucket = _attempts[key]
    while bucket and now - bucket[0] > _WINDOW_SECONDS:
        bucket.popleft()
    if len(bucket) >= _MAX_ATTEMPTS:
        raise HTTPException(status_code=429, detail="Too many attempts. Try again in a minute.")
    bucket.append(now)


def get_case_owned(case_id: str, user: User, db: Session):
    from app.db.models import Case

    case = db.get(Case, case_id)
    if not case or case.user_id != user.id:
        raise HTTPException(status_code=404, detail="Case not found")
    return case
