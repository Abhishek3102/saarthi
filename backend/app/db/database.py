from __future__ import annotations

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

engine = create_engine(
    settings.DATABASE_URL,
    connect_args={"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {},
)

if settings.DATABASE_URL.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):  # pragma: no cover
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def run_migrations() -> None:
    """Tiny SQLite column migrations: add missing columns, ignore existing ones.

    create_all() only creates NEW tables; columns added later to existing
    tables need explicit ALTERs. Each is idempotent.
    """
    if not settings.DATABASE_URL.startswith("sqlite"):
        return
    from sqlalchemy import text

    statements = [
        ("users", "profile_shared", "BOOLEAN DEFAULT 0"),
        ("users", "profile_json", "JSON DEFAULT '{}'"),
    ]
    with engine.connect() as conn:
        for table, column, ddl in statements:
            try:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))
                conn.commit()
            except Exception:  # column already exists
                conn.rollback()


def get_db() -> Session:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
