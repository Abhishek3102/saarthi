"""Raahat API entrypoint."""
from __future__ import annotations

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.database import SessionLocal, engine
from app.db.models import Base
from app.api.routes import auth, vault, cases, journey, privacy, saathi, sos, shield, debt
from app.seed.seed_data import seed

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    docs_url="/docs" if settings.ENVIRONMENT != "production" else None,
    redoc_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def validation_handler(_request: Request, exc: RequestValidationError):
    # Do not echo raw internals back to the client
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={"detail": "Invalid input", "errors": [
            {"field": ".".join(str(p) for p in e.get("loc", [])[1:]), "message": e.get("msg", "")}
            for e in exc.errors()
        ]},
    )


@app.on_event("startup")
def on_startup() -> None:
    from app.db.database import run_migrations

    run_migrations()
    Base.metadata.create_all(bind=engine)
    db: Session = SessionLocal()
    try:
        seed(db)
    finally:
        db.close()


@app.get("/health")
def health():
    return {"status": "ok", "app": settings.APP_NAME, "version": settings.VERSION}


app.include_router(auth.router, prefix="/api")
app.include_router(vault.router, prefix="/api")
app.include_router(cases.router, prefix="/api")
app.include_router(journey.router, prefix="/api")
app.include_router(privacy.router, prefix="/api")
app.include_router(saathi.router, prefix="/api")
app.include_router(sos.router, prefix="/api")
app.include_router(shield.router, prefix="/api")
app.include_router(debt.router, prefix="/api")
