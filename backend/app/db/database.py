"""MongoDB access layer.

Replaces the previous SQLAlchemy/SQLite engine with PyMongo while keeping the
exact same schema: one collection per former table, same field names. The
MongoSession below speaks the small subset of the SQLAlchemy Session API the
routes use (get / query / add / add_all / commit / refresh / delete), so route
code stays unchanged.
"""
from __future__ import annotations

from pymongo import ASCENDING, MongoClient
from pymongo.errors import OperationFailure

from app.core.config import settings

client = MongoClient(settings.MONGODB_URI, serverSelectionTimeoutMS=8000)
mongo_db = client[settings.MONGODB_DB]

# Former SQL foreign keys -> Mongo cascade map (same on-delete behaviour).
_CASE_CHILDREN = ("documents", "calculations", "loans_and_recovery")
_USER_OWNED = (
    "vault_members",
    "cases",
    "loan_entries",
    "rejection_records",
    "harassment_logs",
    "sos_plans",
    "privacy_audit_logs",
    "consent_grants",
)


def _ensure_unique(coll: str, field: str, name: str) -> None:
    """Idempotent unique index: replaces any plain index on the same key."""
    collection = mongo_db[coll]
    for index in collection.list_indexes():
        if index.get("unique") and list(index["key"].items()) == [(field, ASCENDING)]:
            return
    try:
        collection.drop_index(f"{field}_1")
    except OperationFailure:
        pass  # no plain index existed
    collection.create_index([(field, ASCENDING)], unique=True, name=name)


def ensure_indexes() -> None:
    """Create the indexes the SQL schema guaranteed (unique email, FK lookups)."""
    for coll in _USER_OWNED:
        mongo_db[coll].create_index([("user_id", ASCENDING)])
    for coll in _CASE_CHILDREN:
        if coll != "loans_and_recovery":  # gets a unique index below
            mongo_db[coll].create_index([("case_id", ASCENDING)])
    _ensure_unique("users", "email", "uniq_email")
    _ensure_unique("loans_and_recovery", "case_id", "uniq_case_id")


class Query:
    """Mongo-backed equivalent of the SQLAlchemy query methods in use."""

    def __init__(self, session: "MongoSession", model):
        self.session = session
        self.model = model
        self._filters: list[dict] = []
        self._sort: list[tuple] | None = None

    def filter(self, *criteria) -> "Query":
        self._filters.extend(criteria)
        return self

    def filter_by(self, **kwargs) -> "Query":
        self._filters.extend({k: v} for k, v in kwargs.items())
        return self

    def order_by(self, *specs) -> "Query":
        sort: list[tuple] = []
        for spec in specs:
            if isinstance(spec, list):
                sort.extend(spec)  # Field.asc() / Field.desc()
            else:
                sort.append((spec.name, 1))  # bare Field = ascending
        self._sort = sort or None
        return self

    def _mongo_filter(self) -> dict:
        merged: dict = {}
        extra: list[dict] = []
        for criterion in self._filters:
            for key, value in criterion.items():
                if key in merged and merged[key] != value:
                    extra.append({key: value})
                else:
                    merged[key] = value
        if extra:
            return {"$and": [merged, *extra]}
        return merged

    def _cursor(self):
        cursor = self.session._col(self.model).find(self._mongo_filter())
        if self._sort:
            cursor = cursor.sort(self._sort)
        return cursor

    def all(self) -> list:
        return [self.model.from_doc(d) for d in self._cursor()]

    def first(self):
        docs = list(self._cursor().limit(1))
        return self.model.from_doc(docs[0]) if docs else None

    def count(self) -> int:
        return self.session._col(self.model).count_documents(self._mongo_filter())

    def delete(self) -> int:
        result = self.session._col(self.model).delete_many(self._mongo_filter())
        return result.deleted_count


class MongoSession:
    """Unit-of-work shim over PyMongo: add() stages, commit() upserts."""

    def __init__(self, database):
        self._db = database
        self._pending: list = []

    def _col(self, model):
        return self._db[model.collection]

    def add(self, obj) -> None:
        self._pending.append(obj)

    def add_all(self, objs) -> None:
        self._pending.extend(objs)

    def flush(self) -> None:
        # Ids are generated client-side, so nothing to push early.
        pass

    def commit(self) -> None:
        for obj in self._pending:
            doc = obj.to_doc()
            self._col(type(obj)).replace_one({"_id": doc["_id"]}, doc, upsert=True)
        self._pending.clear()

    def rollback(self) -> None:
        self._pending.clear()

    def refresh(self, obj) -> None:
        doc = self._col(type(obj)).find_one({"_id": obj.id})
        if doc:
            fresh = type(obj).from_doc(doc)
            for name in type(obj).FIELDS:
                setattr(obj, name, getattr(fresh, name))

    def get(self, model, id_):
        doc = self._col(model).find_one({"_id": id_})
        return model.from_doc(doc) if doc else None

    def query(self, model) -> Query:
        return Query(self, model)

    def delete(self, obj) -> None:
        # Cascade like the SQL foreign keys (ON DELETE CASCADE) did.
        if type(obj).collection == "users":
            case_ids = [
                c["_id"]
                for c in self._db["cases"].find({"user_id": obj.id}, {"_id": 1})
            ]
            for coll in _CASE_CHILDREN:
                self._db[coll].delete_many({"case_id": {"$in": case_ids}})
            for coll in _USER_OWNED:
                self._db[coll].delete_many({"user_id": obj.id})
        elif type(obj).collection == "cases":
            for coll in _CASE_CHILDREN:
                self._db[coll].delete_many({"case_id": obj.id})
        self._col(type(obj)).delete_one({"_id": obj.id})

    def close(self) -> None:
        self._pending.clear()


def get_db() -> MongoSession:
    session = MongoSession(mongo_db)
    try:
        yield session
    finally:
        session.close()
