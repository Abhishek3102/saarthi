"""Authentication: register, login, logout, me. Custom JWT (HS256) + bcrypt."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pymongo.errors import DuplicateKeyError

from app.api.deps import get_current_user, rate_limit_auth
from app.core.config import settings
from app.core.security import create_access_token, hash_password, verify_password
from app.db.database import MongoSession, get_db
from app.db.models import User
from app.schemas.schemas import (
    LoginRequest,
    ProfileDecisionIn,
    RegisterRequest,
    TokenResponse,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE_NAME = "saarthi_token"


def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.ENVIRONMENT == "production",
        samesite="lax",
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )


@router.post("/register", response_model=TokenResponse, status_code=201, dependencies=[Depends(rate_limit_auth)])
def register(payload: RegisterRequest, response: Response, db: MongoSession = Depends(get_db)):
    email = payload.email.lower().strip()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        # Generic message: do not leak which emails exist beyond signup UX needs
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")
    user = User(
        name=payload.name.strip(),
        email=email,
        phone=payload.phone,
        preferred_lang=payload.preferred_lang,
        role=payload.role,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    try:
        db.commit()
    except DuplicateKeyError:
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    db.refresh(user)
    token = create_access_token(user.id)
    _set_cookie(response, token)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse, dependencies=[Depends(rate_limit_auth)])
def login(payload: LoginRequest, response: Response, db: MongoSession = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    # Constant-ish work whether or not the user exists (verify against a dummy hash on miss)
    if user is None:
        verify_password(payload.password, hash_password("timing-equalizer"))
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    token = create_access_token(user.id)
    _set_cookie(response, token)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return UserOut.model_validate(user)


@router.patch("/profile", response_model=UserOut)
def save_profile(
    payload: ProfileDecisionIn,
    user: User = Depends(get_current_user),
    db: MongoSession = Depends(get_db),
):
    """Record the yes/no gate answer. Profile data is stored only if shared."""
    if payload.shared and payload.profile is None:
        raise HTTPException(status_code=422, detail="Profile details are required when sharing.")
    user.profile_shared = payload.shared
    user.profile_json = payload.profile.model_dump() if payload.shared else {}
    db.add(user)
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)
