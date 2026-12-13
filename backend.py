"""Authenticated, account-scoped storage for Credora's dashboard."""
import csv
import io
import json
import math
import re
import secrets
import sqlite3
import threading
from collections import Counter, defaultdict
from contextlib import closing, contextmanager
from datetime import UTC, date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

import wafer
from screening import NEG, POS, SIGNALS, assess, classifier, fingerprint

api = APIRouter(prefix="/api")
MAX_BYTES = 32 * 1024 * 1024
MAX_ROWS = 60000
DECISIONS = ["Confirm suspicious", "Mark as likely genuine", "Mark as uncertain",
             "Request additional investigation", "Restore excluded feedback", "Escalate to senior auditor"]
STAGES = ["Open", "Assigned", "Under investigation", "Awaiting evidence", "Escalated",
          "Confirmed manipulation", "Cleared", "Inconclusive", "Closed"]
FIELDS = ("text", "rating", "category", "market", "seller", "product", "reviewer", "date", "verified",
          "sourceId", "sourceURL", "url", "model", "variant", "launch", "truth")
ALIASES = {
    "text": ["text_", "text", "review_text", "review", "content", "body"],
    "rating": ["rating", "stars", "star_rating"], "category": ["category", "product_category"],
    "market": ["marketplace", "market"], "seller": ["seller_name", "seller", "seller_id"],
    "product": ["product_name", "product", "product_id"], "reviewer": ["reviewer_id", "user_id", "reviewer"],
    "date": ["timestamp", "review_date", "date"], "verified": ["verified_purchase", "verified"],
    "sourceId": ["review_id", "reviewid", "source_id"], "sourceURL": ["review_url", "review_link"],
    "url": ["product_url", "listing_url"], "model": ["model", "listed_model", "sku_model"],
    "variant": ["variant", "reviewed_variant", "reviewed_model"], "launch": ["launch_date", "release_date"],
    "truth": ["label", "truth", "expected", "ground_truth"]
}


def migrate(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS members (
        owner INTEGER REFERENCES users(id), member INTEGER REFERENCES users(id),
        role TEXT NOT NULL CHECK(role IN ('Admin','Analyst','Auditor','Viewer')),
        PRIMARY KEY(owner,member), CHECK(owner<>member));
    CREATE INDEX IF NOT EXISTS membership ON members(member);
    CREATE TABLE IF NOT EXISTS datasets (
        id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL REFERENCES users(id),
        name TEXT NOT NULL, created TEXT NOT NULL, size INTEGER DEFAULT 0, skipped INTEGER DEFAULT 0,
        threshold INTEGER NOT NULL DEFAULT 50, version INTEGER NOT NULL DEFAULT 0);
    CREATE UNIQUE INDEX IF NOT EXISTS inbox ON datasets(owner) WHERE name='';
    CREATE INDEX IF NOT EXISTS by_owner ON datasets(owner);
    CREATE TABLE IF NOT EXISTS bulk_runs (
        dataset INTEGER PRIMARY KEY REFERENCES datasets(id) ON DELETE CASCADE,
        counts TEXT NOT NULL, issues TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS reviews (
        dataset INTEGER REFERENCES datasets(id) ON DELETE CASCADE, ref TEXT NOT NULL,
        fingerprint TEXT NOT NULL, content TEXT NOT NULL, decision TEXT DEFAULT '', note TEXT DEFAULT '',
        PRIMARY KEY(dataset,ref));
    CREATE INDEX IF NOT EXISTS matching_text ON reviews(dataset,fingerprint);
    CREATE TABLE IF NOT EXISTS records (
        dataset INTEGER REFERENCES datasets(id) ON DELETE CASCADE, kind TEXT NOT NULL,
        ref TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(dataset,kind,ref));
    CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL REFERENCES users(id),
        dataset INTEGER REFERENCES datasets(id) ON DELETE SET NULL, actor INTEGER REFERENCES users(id),
        action TEXT NOT NULL, subject TEXT NOT NULL, kind TEXT NOT NULL, created TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS event_history ON events(owner, dataset, id);
    CREATE TABLE IF NOT EXISTS preferences (
        account INTEGER PRIMARY KEY REFERENCES users(id), data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS read_positions (
        account INTEGER REFERENCES users(id), dataset INTEGER REFERENCES datasets(id) ON DELETE CASCADE,
        last_event INTEGER NOT NULL, PRIMARY KEY(account,dataset));
    CREATE TABLE IF NOT EXISTS private_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT, account INTEGER REFERENCES users(id),
        dataset INTEGER REFERENCES datasets(id) ON DELETE CASCADE, kind TEXT NOT NULL,
        thread TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS account_history ON private_history(account,dataset,kind,id);
    """)


def now():
    return datetime.now(UTC).isoformat(timespec="seconds")


def dump(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def problem(status, message):
    raise HTTPException(status, message)


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, str_max_length=512)


class Filters(Model):
    period: Literal["All dates", "7 days", "30 days", "90 days", "Custom range"] = "All dates"
    start: date | None = None
    end: date | None = None
    category: str = ""
    seller: str = ""
    market: str = ""


class Preferences(Model):
    active: int | None = None
    dark: bool | None = None
    hidden: list[int] | None = Field(None, max_length=5)
    short: bool | None = None
    focus: bool | None = None
    general: bool | None = None
    still: bool | None = None


class Store:
    def __init__(self, db, account, owner, role, dataset):
        self.db, self.account, self.owner, self.role, self.ds = db, account, owner, role, dataset
        self.id = dataset["id"] if dataset else None

    def log(self, action, subject, kind="Activity"):
        self.db.execute("INSERT INTO events(owner,dataset,actor,action,subject,kind,created) VALUES(?,?,?,?,?,?,?)",
                        (self.owner, self.id, self.account, action, subject, kind, now()))

    def history(self, all_events=False):
        where = "e.owner=?" if all_events else "e.owner=? AND (e.dataset=? OR e.dataset IS NULL)"
        args = (self.owner,) if all_events else (self.owner, self.id)
        return [dict(row) for row in self.db.execute(f"""
            SELECT e.id,e.action,e.subject,e.kind AS type,e.created AS "when",u.name AS actor
            FROM events e JOIN users u ON u.id=e.actor WHERE {where} ORDER BY e.id DESC LIMIT 1000""", args)]

    def private(self, kind, body, thread=""):
        return self.db.execute("INSERT INTO private_history(account,dataset,kind,thread,body,created) VALUES(?,?,?,?,?,?)",
                               (self.account, self.id, kind, thread, dump(body), now())).lastrowid

    def recent(self, kind, limit):
        return [dict(json.loads(row["body"]), thread=row["thread"], created=row["created"], exchangeId=row["id"])
                for row in self.db.execute("""SELECT id,body,thread,created FROM private_history
                    WHERE account=? AND dataset=? AND kind=? ORDER BY id DESC LIMIT ?""",
                    (self.account, self.id, kind, limit))]

    def prefs(self):
        row = self.db.execute("SELECT data FROM preferences WHERE account=?", (self.account,)).fetchone()
        return json.loads(row[0]) if row else {}

    def update_prefs(self, **values):
        prefs = {**self.prefs(), **values}
        self.db.execute("INSERT INTO preferences VALUES (?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data",
                        (self.account, dump(prefs)))
        return prefs

    def get(self, kind, ref):
        row = self.db.execute("SELECT body FROM records WHERE dataset=? AND kind=? AND ref=?",
                              (self.id, kind, ref)).fetchone()
        if not row:
            problem(404, "Record not found.")
        return json.loads(row[0])

    def put(self, kind, ref, value):
        self.db.execute("""INSERT INTO records VALUES(?,?,?,?) ON CONFLICT(dataset,kind,ref)
                         DO UPDATE SET body=excluded.body""", (self.id, kind, ref, dump(value)))

    def new_id(self, kind, prefix):
        count = self.db.execute("SELECT count(*) FROM records WHERE dataset=? AND kind=?", (self.id, kind)).fetchone()[0]
        return f"{prefix}-{count + (101 if kind == 'cases' else 1):03d}"

    def metadata(self):
        data = {k: [] for k in ("cases", "watch", "docs", "notes", "jobs")}
        for row in self.db.execute("SELECT kind, body FROM records WHERE dataset=? ORDER BY rowid DESC", (self.id,)):
            data[row["kind"]].append(json.loads(row["body"]))
        data["log"] = self.history()
        cursor = self.db.execute("SELECT last_event FROM read_positions WHERE account=? AND dataset=?",
                                 (self.account, self.id)).fetchone()
        data["read"] = not data["log"] or bool(cursor and cursor[0] >= data["log"][0]["id"])
        data["threshold"], data["version"] = self.db.execute(
            "SELECT threshold,version FROM datasets WHERE id=?", (self.id,)).fetchone()
        return data

    def review(self, ref):
        row = self.db.execute("SELECT content FROM reviews WHERE dataset=? AND ref=?", (self.id, ref)).fetchone()
        if not row:
            problem(404, "Review not found.")
        return json.loads(row[0])

    def rows(self, filters=None):
        rows = []
        for r in self.db.execute("SELECT content,decision,note FROM reviews WHERE dataset=? ORDER BY ref", (self.id,)):
            item = json.loads(r[0])
            if r[1]:
                item.update(decision=r[1], note=r[2])
            rows.append(item)
        if not filters:
            return rows
        start, end = str(filters.start or ""), str(filters.end or "")
        if filters.period not in ("All dates", "Custom range"):
            latest = max((r["date"] for r in rows), default="")
            if latest:
                start = (date.fromisoformat(latest) - timedelta(days=int(filters.period.split()[0])-1)).isoformat()
        return [r for r in rows if (not start or r["date"] >= start)
                and (not end or r["date"] and r["date"] <= end)
                and all(not val or r[key] == val for key, val in
                        (("category", filters.category), ("market", filters.market), ("seller", filters.seller)))]

    def analyze(self, text, rating, category):
        key = fingerprint(text)
        n = self.db.execute("SELECT count(*) FROM reviews WHERE dataset=? AND fingerprint=?", (self.id, key)).fetchone()[0]
        row = assess([dict(text=text, rating=rating, category=category)], {key: n+1})[0]
        row["matches"] = n
        row["threshold"] = self.ds["threshold"]
        return row


@contextmanager
def store(request, dataset_id=None, permission="read", *, versioned=False, write=False):
    user = request.app.state.identity(request)
    if not user:
        problem(401, "Sign in to continue.")
    uid = user["id"]
    if request.headers.get("X-Account", str(uid)) != str(uid):
        problem(409, "The signed-in account changed. Reload the page.")
    with closing(request.app.state.connect()) as db, db:
        db.execute("BEGIN IMMEDIATE" if write or versioned else "BEGIN")
        ds = None
        if dataset_id is not None:
            ds = db.execute("SELECT * FROM datasets WHERE id=?", (dataset_id,)).fetchone()
            if not ds:
                problem(404, "Dataset not found.")
            owner = ds["owner"]
        else:
            value = request.headers.get("X-Workspace", str(uid))
            if not re.fullmatch(r"[0-9]{1,18}", value):
                problem(400, "Choose a valid workspace.")
            owner = int(value)
        role = "Owner"
        if owner != uid:
            grant = db.execute("SELECT role FROM members WHERE owner=? AND member=?", (owner, uid)).fetchone()
            if not grant:
                problem(404, "Workspace or dataset not found.")
            role = grant[0]
        if permission not in {
            "Owner": {"read","edit","import","manage","team"},
            "Admin": {"read","edit","import","manage"},
            "Analyst": {"read","edit","import"},
            "Auditor": {"read","edit"},
            "Viewer": {"read"}
        }[role]:
            problem(403, "Your workspace role does not allow this change.")
        if versioned:
            check_version(request, ds)
            db.execute("UPDATE datasets SET version=version+1 WHERE id=?", (dataset_id,))
        yield Store(db, uid, owner, role, ds)


def check_version(request, ds):
    token = request.headers.get("If-Match")
    if token is None:
        problem(428, "Supply the dataset version in If-Match.")
    if token.strip('"') != str(ds["version"]):
        problem(409, "This dataset changed in another tab. Reload it before saving.")


def measurements(result):
    # Allowlist local measurements. Never include raw rows, filenames, notes or identities.
    allowed = ("rating", "tone", "tags", "ruleScore", "generatedScore", "score", "matches",
               "threshold", "n", "count", "retained", "trust", "original", "adjusted", "signals", "fields")
    return {k: result[k] for k in allowed if k in result}


def explain(kind, result):
    text, status = wafer.generate(kind, measurements(result))
    if text:
        result["aiSummary"] = text
        result["aiModel"] = wafer.MODEL
    result["aiStatus"] = status


def roster(s):
    return [dict(row) for row in s.db.execute("""
        SELECT id,name,'Owner' AS role FROM users WHERE id=?
        UNION ALL SELECT u.id,u.name,m.role FROM users u JOIN members m ON m.member=u.id WHERE m.owner=?
    """, (s.owner, s.owner))]


def spaces(s):
    return [dict(row) for row in s.db.execute("""
        SELECT id,name,'Owner' AS role FROM users WHERE id=?
        UNION ALL SELECT u.id,u.name,m.role FROM users u JOIN members m ON m.owner=u.id WHERE m.member=?
    """, (s.account, s.account))]


@api.get("/workspace")
def bootstrap(request: Request):
    with store(request, write=True) as s:
        prefs = s.prefs()
        available = spaces(s)
        if "X-Workspace" not in request.headers:
            chosen = next((w for w in available if w["id"] == prefs.get("owner")), available[0])
            s.owner, s.role = chosen["id"], chosen["role"]
        s.db.execute("INSERT OR IGNORE INTO datasets(owner,name,created) VALUES(?,'',?)", (s.owner, now()))
        sets = [dict(row) for row in s.db.execute("""SELECT id,name,size,skipped,created,version FROM datasets
            WHERE owner=? ORDER BY (name='') DESC,id""", (s.owner,))]
        s.id = next((d["id"] for d in sets if d["id"] == prefs.get("active")), sets[0]["id"])
        result = dict(account=s.account, owner=s.owner, role=s.role, spaces=available, team=roster(s),
                      datasets=sets, active=s.id, prefs=prefs, state=s.metadata(),
                      chats=s.recent("chat", 250), analyses=s.recent("analysis", 25))
    result["model"] = classifier()[-1]
    return result


@api.get("/model")
def performance(request: Request):
    with store(request):
        return classifier()[-1]


@api.patch("/preferences")
def preferences(data: Preferences, request: Request):
    with store(request, write=True) as s:
        values = data.model_dump(exclude_none=True)
        if data.active is not None:
            if not s.db.execute("SELECT 1 FROM datasets WHERE owner=? AND id=?", (s.owner, data.active)).fetchone():
                problem(404, "Dataset not found.")
            values["owner"] = s.owner
        return s.update_prefs(**values)


@api.get("/events")
def events(request: Request):
    with store(request) as s:
        return s.history(all_events=True)


@api.post("/datasets/{dataset_id}/notifications/read")
def read_notifications(dataset_id: int, request: Request, through: int):
    with store(request, dataset_id, write=True) as s:
        if not s.db.execute("""SELECT 1 FROM events WHERE owner=? AND id=?
                               AND (dataset=? OR dataset IS NULL)""", (s.owner, through, s.id)).fetchone():
            problem(404, "Update not found.")
        s.db.execute("""INSERT INTO read_positions VALUES(?,?,?) ON CONFLICT(account,dataset)
                        DO UPDATE SET last_event=max(last_event,excluded.last_event)""",
                     (s.account, s.id, through))
        return {"read": True}


class Member(Model):
    email: str = Field(min_length=3, max_length=254)
    role: Literal["Admin","Analyst","Auditor","Viewer"]


@api.post("/members")
def member(data: Member, request: Request):
    with store(request, permission="team", write=True) as s:
        person = s.db.execute("SELECT id,name FROM users WHERE email=?", (data.email.casefold(),)).fetchone()
        if not person:
            problem(404, "Use an existing Credora account email. No invitation was sent.")
        if person["id"] == s.owner:
            problem(422, "You already own this workspace.")
        if s.db.execute("SELECT 1 FROM members WHERE owner=? AND member=?", (s.owner, person["id"])).fetchone():
            problem(409, "This account is already on the team.")
        s.db.execute("INSERT INTO members VALUES (?,?,?)", (s.owner, person["id"], data.role))
        s.log("Granted " + data.role + " access", person["name"], "Team")
        return roster(s)


class Role(Model):
    role: Literal["Admin","Analyst","Auditor","Viewer"]


@api.patch("/members/{member_id}")
@api.delete("/members/{member_id}")
def change_member(member_id: int, request: Request, data: Role | None = None):
    with store(request, permission="team", write=True) as s:
        person = next((u for u in roster(s) if u["id"] == member_id and member_id != s.owner), None)
        if not person:
            problem(404, "Team member not found.")
        if request.method == "DELETE":
            s.db.execute("DELETE FROM members WHERE owner=? AND member=?", (s.owner, member_id))
            s.log("Access removed", person["name"], "Team")
        elif data:
            s.db.execute("UPDATE members SET role=? WHERE owner=? AND member=?", (data.role, s.owner, member_id))
            s.log("Role changed to " + data.role, person["name"], "Team")
        else:
            problem(422, "Select a role.")
        return roster(s)


def primary_counts(rows):
    """Count one primary signal per flag at import time, before manual decisions."""
    counts = [0] * len(SIGNALS)
    for row in rows:
        if row["score"] >= 50:
            for i in (1, 0, 3, 2, 6, 4, 5):
                if SIGNALS[i] in row["tags"]:
                    counts[i] += 1
                    break
    return counts


@api.get("/bulk-runs")
def bulk_runs(request: Request):
    with store(request) as s:
        runs = []
        for item in s.db.execute("""SELECT d.id,d.name,d.created,d.size,d.skipped,b.counts
                FROM datasets d LEFT JOIN bulk_runs b ON d.id=b.dataset
                WHERE d.owner=? AND d.name<>'' ORDER BY d.id DESC""", (s.owner,)):
            # Older imports have review scores but no stored summary or skip reasons.
            if item["counts"] is None:
                rows = s.db.execute("SELECT content FROM reviews WHERE dataset=?", (item["id"],))
                counts = primary_counts(json.loads(row[0]) for row in rows)
            else:
                counts = json.loads(item["counts"])
            runs.append(dict(id=item["id"], name=item["name"], created=item["created"], counts=counts,
                             total=item["size"], skipped=item["skipped"], flagged=sum(counts),
                             threshold=50, hasIssues=item["counts"] is not None and item["skipped"] > 0))
        return runs


@api.get("/datasets/{dataset_id}/skipped")
def skipped_rows(dataset_id: int, request: Request):
    with store(request, dataset_id) as s:
        row = s.db.execute("SELECT issues FROM bulk_runs WHERE dataset=?", (s.id,)).fetchone()
        return json.loads(row[0]) if row else []


class BulkTask:
    """An in-flight upload on the local server. Pauses never hold a database lock."""
    def __init__(self):
        self.condition = threading.Condition()
        self.paused = self.cancelled = self.saving = False
        self.done = self.total = 0
        self.stage = "Checking rows"

    def control(self, command):
        with self.condition:
            if not self.saving and command != "status":
                self.paused = command == "pause"
                self.cancelled |= command == "cancel"
                self.condition.notify_all()
            return dict(stage=self.stage, done=self.done, total=self.total, paused=self.paused,
                        saving=self.saving, cancelled=self.cancelled)

    def checkpoint(self, stage, done=0, total=0, saving=False):
        with self.condition:
            self.stage, self.done, self.total = stage, done, total
            if not self.condition.wait_for(lambda: not self.paused or self.cancelled, timeout=300):
                problem(409, "The paused run expired. No dataset was saved.")
            if self.cancelled:
                problem(409, "Analysis canceled. No dataset was saved.")
            self.saving = saving


_imports = {}
_imports_lock = threading.Lock()


@api.post("/bulk-progress/{run}")
def bulk_progress(run: str, request: Request, command: Literal["status", "pause", "resume", "cancel"]="status"):
    with store(request, permission="import") as s:
        with _imports_lock:
            task = _imports.get((s.account, s.owner, run))
    return task.control(command) if task else {"stage": "idle"}


def parse_csv(raw, mapping, task=None):
    try:
        reader = csv.reader(io.StringIO(raw.decode("utf-8-sig"), newline=""), strict=True)
        headers = [h.strip().lower().replace(" ", "_") for h in next(reader)]
        if not headers or len(headers) > 150:
            problem(422, "Include a header with up to 150 columns.")
        if mapping:
            columns = json.loads(mapping)
            if not isinstance(columns, dict) or set(columns) - set(FIELDS):
                problem(422, "Invalid column mapping.")
            columns = {k: int(v) for k, v in columns.items() if v != ""}
        else:
            columns = {k: next(headers.index(h) for h in aliases if h in headers)
                       for k, aliases in ALIASES.items() if any(h in headers for h in aliases)}
        if "text" not in columns or any(i < 0 or i >= len(headers) or
                (headers[i] in ALIASES["truth"] and key != "truth") for key, i in columns.items()):
            problem(422, "Choose a review text column and exclude labels.")
        rows, reviewers, issues = [], {}, []
        i = 0
        for record in reader:
            if not record:
                continue
            i += 1
            if i > MAX_ROWS:
                problem(413, f"Import up to {MAX_ROWS:,} reviews per dataset.")
            if task and i % 512 == 0:
                task.checkpoint("Checking rows", i)
            row = {k: record[columns[k]].strip() if k in columns and columns[k] < len(record) else "" for k in FIELDS}
            reason = ""
            rating = None
            if len(record) > len(headers):
                reason = "Extra values beyond the header"
            elif not row["text"]:
                reason = "Missing review text"
            elif len(row["text"]) > 16000:
                reason = "Review exceeds 16,000 characters"
            elif any(len(row[key]) > 512 for key in FIELDS[1:]):
                reason = "Field exceeds 512 characters"
            elif row["rating"]:
                if re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", row["rating"]):
                    rating = float(row["rating"])
                if rating is None or not 1 <= rating <= 5:
                    reason = "Rating outside 1–5"
            if reason:
                issues.append(dict(row=i, reason=reason, rating=row["rating"][:80], text=row["text"][:140]))
                continue
            try:
                stamp = datetime.fromisoformat(row["date"])
                if stamp.tzinfo:
                    stamp = stamp.astimezone(UTC)
                posted = stamp.date().isoformat()
            except (ValueError, OverflowError):
                posted = ""
            reviewer = row["reviewer"]
            row.update(id=f"R-{i:05d}", row=i, rating=rating, timestamp=row["date"], date=posted,
                       reviewer=reviewers.setdefault(reviewer, f"U-{len(reviewers)+1}") if reviewer else "")
            rows.append(row)
    except (UnicodeError, csv.Error, StopIteration, ValueError, TypeError, OverflowError):
        problem(422, "Check the column mapping and provide a UTF-8 CSV with a header.")
    if not rows:
        problem(422, "No valid review rows. Check text and ratings from 1 to 5.")
    duplicates = Counter(fingerprint(r["text"]) for r in rows)
    for offset in range(0, len(rows), 1024):
        if task:
            task.checkpoint("Checking signals", offset, len(rows))
        assess(rows[offset:offset+1024], duplicates)
    return rows, issues


def import_csv(request, raw, mapping, name, owner, task=None):
    rows, issues = parse_csv(raw, mapping, task)
    skipped = len(issues)
    counts = primary_counts(rows)
    if task:
        task.checkpoint("Saving results", len(rows), len(rows), saving=True)
    with store(request, permission="import", write=True) as s:
        if s.owner != owner:
            problem(409, "Workspace changed during import.")
        s.id = s.db.execute("INSERT INTO datasets(owner,name,created,size,skipped) VALUES (?,?,?,?,?)",
                            (s.owner, name, now(), len(rows), skipped)).lastrowid
        s.db.executemany("INSERT INTO reviews(dataset,ref,fingerprint,content) VALUES (?,?,?,?)",
                         ((s.id, r["id"], fingerprint(r["text"]), dump(r)) for r in rows))
        s.db.execute("INSERT INTO bulk_runs(dataset,counts,issues) VALUES (?,?,?)",
                     (s.id, dump(counts), dump(issues)))
        s.log(f"Imported {len(rows):,} reviews", name, "Dataset")
        s.update_prefs(active=s.id, owner=s.owner)
        return dict(id=s.id, imported=len(rows), skipped=skipped, flagged=sum(r["score"] >= 50 for r in rows))


@api.post("/datasets", status_code=201)
async def upload(request: Request, name: str, mapping: str = "", run: str = ""):
    name = name.strip()
    if not name or len(name) > 255 or len(mapping) > 2048:
        problem(422, "Choose a CSV with a valid filename.")
    with store(request, permission="import") as s:
        owner, key = s.owner, (s.account, s.owner, run)
    task = None
    if run:
        if not re.fullmatch("[a-zA-Z0-9-]{1,64}", run):
            problem(422, "Invalid run ID.")
        task = BulkTask()
        with _imports_lock:
            if key in _imports:
                problem(409, "This import is already running.")
            _imports[key] = task
    try:
        raw = bytearray()
        async for chunk in request.stream():
            if len(raw) + len(chunk) > MAX_BYTES:
                problem(413, "CSV files may be up to 32 MB.")
            raw.extend(chunk)
        return await run_in_threadpool(import_csv, request, raw, mapping, name, owner, task)
    finally:
        if task:
            with _imports_lock:
                _imports.pop(key, None)


@api.get("/datasets/{dataset_id}/reviews")
def reviews(dataset_id: int, request: Request):
    with store(request, dataset_id) as s:
        return JSONResponse(dict(version=s.ds["version"], rows=s.rows()))


@api.delete("/datasets/{dataset_id}")
def remove_dataset(dataset_id: int, request: Request):
    with store(request, dataset_id, "manage", versioned=True) as s:
        if not s.ds["name"]:
            problem(422, "The default workspace cannot be removed.")
        s.log("Removed dataset", s.ds["name"], "Dataset")
        s.db.execute("DELETE FROM datasets WHERE id=?", (s.id,))
        return {"removed": s.id}


class Single(Model):
    text: str = Field(min_length=1, max_length=16000)
    category: str = ""
    rating: float | None = Field(None, ge=1, le=5)


@api.post("/datasets/{dataset_id}/analyze")
def single(dataset_id: int, request: Request, data: Single):
    with store(request, dataset_id) as s:
        result = s.analyze(**data.model_dump())
    explain("review", result)
    with store(request, dataset_id, write=True) as s:
        s.private("analysis", result)
        return result


class Threshold(Model):
    threshold: int = Field(ge=5, le=100)


@api.patch("/datasets/{dataset_id}/settings")
def threshold(dataset_id: int, data: Threshold, request: Request):
    with store(request, dataset_id, "manage", versioned=True) as s:
        s.db.execute("UPDATE datasets SET threshold=? WHERE id=?", (data.threshold, dataset_id))
        s.log("Threshold changed to " + str(data.threshold), s.ds["name"] or "Workspace")
        return s.metadata()


def create_case(s, subject, reason, owner="Unassigned", priority="Medium", review="", due="", escalated=False):
    if review:
        s.review(review)
    if owner != "Unassigned" and owner not in [u["name"] for u in roster(s)]:
        problem(422, "Choose an investigator on this team.")
    ref = s.new_id("cases", "CASE")
    case = dict(id=ref, subject=subject, reason=reason, owner=owner, priority=priority, review=review,
                status="Escalated" if escalated else "Open" if owner == "Unassigned" else "Assigned",
                due=due, resolution="", evidence=[], notes=[], created=now())
    s.put("cases", ref, case)
    s.log("Opened " + ref, subject, "Case")
    return ref


class Decision(Model):
    decision: str
    note: str = Field("", max_length=2000)


@api.put("/datasets/{dataset_id}/reviews/{ref}")
def moderate(dataset_id: int, ref: str, request: Request, data: Decision):
    if data.decision not in DECISIONS:
        problem(422, "Choose a moderation decision.")
    with store(request, dataset_id, "edit", versioned=True) as s:
        row = s.review(ref)
        s.db.execute("UPDATE reviews SET decision=?,note=? WHERE dataset=? AND ref=?",
                     (data.decision, data.note, dataset_id, ref))
        if data.decision in (DECISIONS[3], DECISIONS[5]):
            create_case(s, row["seller"] or row["product"] or ref, data.note or data.decision,
                        priority="High", review=ref, escalated=data.decision == DECISIONS[5])
        s.log(data.decision, ref, "Review")
        return dict(s.metadata(), decision=dict(id=ref, **data.model_dump()))


@api.post("/datasets/{dataset_id}/evidence/{ref}")
def save_evidence(dataset_id: int, ref: str, request: Request):
    with store(request, dataset_id, "edit", versioned=True) as s:
        row = s.review(ref)
        s.put("docs", ref, dict(ref=ref, text=row["text"], subject=row["seller"]))
        s.log("Evidence saved", ref)
        return s.metadata()


class Entity(Model):
    action: Literal["watch", "unwatch", "note"]
    name: str = Field(min_length=1)
    field: Literal["seller", "product", "reviewer"] = "seller"
    note: str = Field("", max_length=12000)


@api.post("/datasets/{dataset_id}/entities")
def entity(dataset_id: int, request: Request, data: Entity):
    with store(request, dataset_id, "edit", versioned=True) as s:
        if not s.db.execute("SELECT 1 FROM reviews WHERE dataset=? AND json_extract(content,?)=? LIMIT 1",
                            (s.id, "$."+data.field, data.name)).fetchone():
            problem(404, "This entity is not in the dataset.")
        if data.action == "note":
            if not data.note:
                problem(422, "Enter a note.")
            s.put("notes", secrets.token_hex(12), data.model_dump())
        elif data.field != "seller":
            problem(422, "Choose a seller.")
        elif data.action == "watch":
            s.put("watch", data.name, data.name)
        else:
            s.db.execute("DELETE FROM records WHERE dataset=? AND kind='watch' AND ref=?", (s.id, data.name))
        s.log({"note":"Added a note","watch":"Added to watchlist","unwatch":"Removed from watchlist"}[data.action],
              data.name, "Entity")
        return s.metadata()


class Case(Model):
    subject: str = Field(min_length=1)
    reason: str = Field(min_length=1, max_length=18000)
    priority: Literal["High", "Medium", "Low"] = "Medium"
    owner: str = "Unassigned"
    review: str = ""
    due: date | None = None
    rowNumbers: list[int] = Field(default_factory=list, max_length=MAX_ROWS)
    observations: str = Field("", max_length=12000)
    next: str = Field("", max_length=12000)


@api.post("/datasets/{dataset_id}/cases", status_code=201)
def add_case(dataset_id: int, data: Case, request: Request):
    with store(request, dataset_id, "edit", versioned=True) as s:
        ref = create_case(s, data.subject, data.reason, data.owner, data.priority, data.review, str(data.due or ""))
        if data.rowNumbers:
            refs = {int(r[0][2:]) for r in s.db.execute("SELECT ref FROM reviews WHERE dataset=?", (s.id,))}
            if not set(data.rowNumbers) <= refs:
                problem(422, "Select evidence from the current dataset.")
            case = s.get("cases", ref)
            case.update(rowNumbers=list(dict.fromkeys(data.rowNumbers)), observations=data.observations, next=data.next)
            s.put("cases", ref, case)
        return dict(s.metadata(), ref=ref)


class CaseChange(Model):
    action: Literal["edit","note","evidence","resolve","reopen","approve","escalate","clear","merge","report"]
    observations: str = Field("", max_length=12000)
    next: str = Field("", max_length=12000)
    text: str = Field("", max_length=12000)
    status: str = ""
    owner: str = "Unassigned"
    priority: Literal["High","Medium","Low"] = "Medium"
    due: date | None = None
    related: str = ""


@api.patch("/datasets/{dataset_id}/cases/{ref}")
def change_case(dataset_id: int, ref: str, data: CaseChange, request: Request):
    with store(request, dataset_id, "edit", versioned=True) as s:
        case = s.get("cases", ref)
        action = data.action
        decision = None
        if action in ("note", "evidence", "resolve") and not data.text:
            problem(422, "Enter a description.")
        if action == "edit":
            if data.status not in STAGES or data.owner not in ["Unassigned", *[m["name"] for m in roster(s)]]:
                problem(422, "Select a valid status and investigator.")
            status = "Assigned" if data.status == "Open" and data.owner != "Unassigned" else data.status
            case.update(owner=data.owner, priority=data.priority, due=str(data.due or ""), status=status)
        elif action == "report":
            case.update(observations=data.observations, next=data.next)
        elif action == "note":
            case["notes"].append(data.text)
        elif action == "evidence":
            case["evidence"].append(data.text)
            s.put("docs", secrets.token_hex(12), dict(ref=ref, text=data.text, subject=case["subject"]))
        elif action == "resolve":
            if data.status not in STAGES[-4:]:
                problem(422, "Choose a resolution.")
            case.update(status=data.status, resolution=data.text)
        elif action == "approve":
            case["notes"].append("Secondary approval requested.")
            case["status"] = "Under investigation"
        elif action == "escalate":
            case["status"] = "Escalated"
        elif action == "reopen":
            case.update(resolution="", status="Open")
        elif action == "clear":
            case.update(resolution="False positive", status="Cleared")
            if case["review"]:
                s.db.execute("UPDATE reviews SET decision=? WHERE dataset=? AND ref=?", (DECISIONS[1], s.id, case["review"]))
                decision = dict(id=case["review"], decision=DECISIONS[1])
        elif action == "merge":
            other = s.get("cases", data.related)
            if ref == data.related or case["subject"] != other["subject"] or other["status"] in STAGES[-4:]:
                problem(422, "Choose a different open case for the same subject.")
            case["notes"].extend(["Merged "+other["id"]+" · "+other["reason"], *other["notes"]])
            case["evidence"].extend(other["evidence"])
            other.update(status="Closed", resolution="Merged into "+ref)
            s.put("cases", other["id"], other)
        case["updated"] = now()
        s.put("cases", ref, case)
        s.log(f"{ref} · {action} · {case['status']}", case["subject"], "Case")
        return dict(s.metadata(), ref=ref, decision=decision)


def flagged(row, threshold):
    if row.get("decision"):
        return row["decision"] not in (DECISIONS[1], DECISIONS[4])
    return row["score"] >= threshold


def summarize(rows, threshold):
    def average(items):
        ratings = [r["rating"] for r in items if r["rating"]]
        return f"{sum(ratings)/len(ratings):.2f}" if ratings else "—"
    kept = [r for r in rows if not flagged(r, threshold)]
    counts = Counter(tag for r in rows for tag in r["tags"])
    return dict(n=len(rows), count=len(rows)-len(kept), retained=len(kept),
                trust=math.floor(100*len(kept)/len(rows)+.5) if rows else None,
                original=average(rows), adjusted=average(kept), threshold=threshold,
                examples=[r["id"] for r in rows if flagged(r, threshold)][:6],
                signals=[[tag, counts[tag]] for tag in SIGNALS],
                fields=[key for key in ("seller","reviewer","date","category","rating","verified")
                        if not any(r[key] for r in rows)])


class Scope(Model):
    filters: Filters = Field(default_factory=Filters)
    field: Literal["seller","reviewer","product"] = "seller"
    subject: str = ""


def selected(s, scope):
    rows = s.rows(scope.filters)
    return [r for r in rows if r[scope.field] == scope.subject] if scope.subject else rows


@api.post("/datasets/{dataset_id}/audits")
def audit(dataset_id: int, data: Scope, request: Request):
    with store(request, dataset_id, "edit") as s:
        check_version(request, s.ds)
        rows = selected(s, data)
        if not rows:
            problem(422, "Select reviews before running an audit.")
        ref = s.new_id("jobs", "AUD")
        job = dict(id=ref, source=s.ds["name"], subject=data.subject or "Current selection",
                   scope=data.model_dump(mode="json"), **summarize(rows, s.ds["threshold"]))
    del rows
    explain("audit", job)
    # Do not hold a SQLite transaction open while waiting for a remote response.
    with store(request, dataset_id, "edit", versioned=True) as s:
        job["when"] = now()
        s.put("jobs", ref, job)
        s.log(ref + " · Audit completed", job["subject"], "Audit")
        return dict(s.metadata(), ref=ref)


@api.post("/datasets/{dataset_id}/report")
def report(dataset_id: int, data: Scope, request: Request):
    with store(request, dataset_id) as s:
        rows = selected(s, data)
        result = dict(dataset=s.ds["name"], version=s.ds["version"], generated=now(),
                    summary=summarize(rows, s.ds["threshold"]), filters=data.model_dump(mode="json"),
                    sentiment=Counter(r["tone"] for r in rows), ratings=Counter(r["rating"] for r in rows if r["rating"]),
                    categories=Counter(r["category"] for r in rows if r["category"]))
    if rows:
        del rows
        explain("report", result["summary"])
    return result


class Chat(Model):
    question: str = Field(min_length=1, max_length=16000)
    thread: str = Field("", pattern="^[a-f0-9]{0,32}$")
    attachment: str = Field("", max_length=16000)
    filename: str = Field("", max_length=255)
    filters: Filters = Field(default_factory=Filters)
    concise: bool = False
    engine: Literal["local","wafer"] = "wafer"
    includeSummary: bool = False
    replaceId: int | None = Field(None, gt=0)


def explain_document(text, filename, facts, engine):
    text = text.strip()
    words = re.findall(r"[A-Za-z][A-Za-z'-]+", text)
    sentences = [s for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]
    paragraphs = [p for p in re.split(r"\n\s*\n", text) if p.strip()]
    lowered = f" {text.lower()} "
    positive, negative = bool(POS.search(lowered)), bool(NEG.search(lowered))
    tone = "mixed" if positive and negative else "positive" if positive else "negative" if negative else "neutral"
    stop = set(("the a an and or of to in is are was were for on at by with as it this that from be "
                "have has had not but his her their our your you we they he she them its into about over "
                "after before more most can could would should will just also than then so if i").split())
    freq = Counter(w.lower() for w in words if len(w) > 3 and w.lower() not in stop)
    keywords = [w for w, _ in freq.most_common(8)]
    minutes = max(1, round(len(words) / 200))
    kind = "Markdown document" if re.search(r"\.md$", filename, re.I) else "text document"
    first = next((s.strip() for s in sentences if s.strip()), "")
    parts = [f"This {kind} has {len(words):,} words across {len(sentences):,} sentences and "
             f"{len(paragraphs):,} paragraph{'s' if len(paragraphs) != 1 else ''}, about a "
             f"{minutes}-minute read."]
    if keywords:
        parts.append("Main topics: " + ", ".join(keywords) + ".")
    parts.append(f"The tone reads {tone}.")
    if first:
        parts.append(f"It begins: “{first[:240]}{'…' if len(first) > 240 else ''}”")
    parts.append("This is a local summary of the attached file. Choose Wafer for a deeper semantic explanation.")
    facts["document"] = dict(words=len(words), sentences=len(sentences),
                             paragraphs=len(paragraphs), tone=tone, keywords=keywords)
    if engine == "wafer":
        facts["documentText"] = wafer.scrub(text[:16000])
    return "\n".join(parts), ["analyzer"]


def answer(s, data, facts):
    question = data.question.lower()
    match = re.match(r"^(?:check|review|analy[sz]e|screen)\s*(?:this (?:text|review))?\s*[:—-]\s*(.+)",
                     data.question, re.I | re.S)
    if data.attachment and not match and re.search(r"\.(txt|md|markdown|csv|log)$", data.filename, re.I):
        return explain_document(data.attachment, data.filename, facts, data.engine)
    if data.attachment or match:
        row = s.analyze(data.attachment or match[1], None, "")
        facts["review"] = measurements(row)
        ml = row["generatedScore"]
        model = f"{ml}/100" if ml is not None else "unavailable"
        return (f"Generated-text estimate {model}. Screening risk {row['score']}/100. "
                + (", ".join(row["tags"]) or "No matching indicators")
                + ". Check the original context before deciding.", ["analyzer", "cases"])
    ref = re.search(r"\bR-\d+\b", question, re.I)
    if ref:
        row = s.review(ref[0].upper())
        facts["review"] = measurements(row)
        return (f"{row['id']} · {row['score']}/100 · " + (", ".join(row["tags"]) or "No wording signals")
                + "\n" + row["text"][:350], ["evidence", "flagged"])
    threshold = s.ds["threshold"]
    rows = s.rows(data.filters)
    for field in ("seller", "category"):
        labels = sorted({r[field] for r in rows if len(r[field]) >= 3}, key=len, reverse=True)
        value = next((label for label in labels if label.lower() in question), None)
        if value:
            rows = [r for r in rows if r[field] == value]
    stats = summarize(rows, threshold)
    facts["selection"] = measurements(stats)
    facts["sentiment"] = dict(Counter(row["tone"] for row in rows))
    counts = Counter(r["seller"] for r in rows if r["seller"] and flagged(r, threshold))
    if re.search(r"\b(email|e-mail|mail|draft)\b", question):
        return (f"Subject — Review follow-up\n\nHi team,\n\nPlease check the {stats['count']:,} flagged reviews "
                "in this selection and record any supporting evidence before escalating.\n\nThanks", ["cases"])
    if re.search(r"\b(case|cases|plan|priorities|schedule|investigation)\b", question) and "seller" not in question:
        open_cases = [c for c in s.metadata()["cases"] if c["status"] not in STAGES[-4:]]
        high = sum(c["priority"] == "High" for c in open_cases)
        facts.update(openCases=len(open_cases), highPriority=high)
        return (f"{len(open_cases)} open cases, including {high} high priority. Review those first, "
                "then inspect flagged reviews. Open Audit cases to start a new investigation.", ["cases","flagged"])
    if not rows:
        return ("This selection has no reviews. Import a CSV or change the filters. "
                "You can also type “Check:” followed by a review. Trust is the percentage of retained reviews.",
                ["bulk", "analyzer"])
    if "seller" in question:
        facts["topSellerFlagCounts"] = [n for _, n in counts.most_common(5)]
        return ("\n".join(f"{name} · {n} flagged" for name,n in counts.most_common(5)) or
                "No flagged reviews with seller IDs are available.", ["sellers","watchlist"])
    if "duplicate" in question or "repet" in question:
        return (f"{stats['signals'][0][1]} reviews repeat normalized text. "
                f"{stats['signals'][2][1]} contain repeated praise.", ["risk","evidence"])
    if any(w in question for w in ("positive","negative","sentiment","feedback")):
        tones = Counter(r["tone"] for r in rows)
        return (", ".join(f"{key} · {value:,}" for key,value in tones.most_common()), ["sentiment"])
    if "rating" in question:
        return (f"Original rating {stats['original']}. After excluding flagged reviews, "
                f"{stats['adjusted']} across {stats['retained']:,} retained reviews. Unrated entries are ignored.",
                ["analytics","reports"])
    text = (f"{len(rows):,} reviews · {stats['count']:,} flagged · trust {stats['trust']}/100. "
            f"Trust measures the share retained at the current {threshold}/100 threshold after analyst decisions.")
    if stats["examples"] and not data.concise:
        text += "\nInspect " + ", ".join(stats["examples"]) + ". Ask about a review ID for its signals."
    return text, ["flagged", "reports", "dashboard"]


@api.get("/chat/status")
def chat_status(request: Request, refresh: bool = False):
    with store(request) as workspace:
        account = workspace.account
    info = wafer.availability(refresh)
    return dict(info, historyMode="account", reviewAccount=str(account), reviewsVersion=1)


def latest_chat(s, thread):
    return s.db.execute("""SELECT id,body FROM private_history WHERE account=? AND dataset=?
        AND kind='chat' AND thread=? ORDER BY id DESC LIMIT 10""",
        (s.account, s.id, thread)).fetchall()


def check_retry(rows, data):
    if data.replaceId is not None:
        if not rows or rows[0]["id"] != data.replaceId:
            problem(409, "Only the latest reply can be replaced. Reload this chat.")
        prior = json.loads(rows[0]["body"])
        if prior["question"] != data.question or prior.get("filename", "") != data.filename:
            problem(409, "The original question has changed.")
        return rows[1:]
    return rows


def prepare_chat(dataset_id, request, data):
    facts, history = {}, []
    with store(request, dataset_id) as s:
        previous = check_retry(latest_chat(s, data.thread), data)
        local, pages = answer(s, data, facts)
        for row in reversed(previous):
            prev = json.loads(row["body"])
            if prev.get("includeSummary") and not data.includeSummary:
                continue
            q = (prev.get("aiQuestion") or prev.get("question") or "").strip()
            a = (prev.get("aiAnswer") or prev.get("answer") or "").strip()
            if q and a:
                history.append({"question": q, "answer": a})
    question = data.question
    explicit = re.match(r"^(?:check|review|analy[sz]e|screen)\s*(?:this (?:text|review))?\s*[:—-]", question, re.I)
    if data.attachment and not explicit and re.search(r"\.(txt|md|markdown|csv|log)$", data.filename, re.I):
        question = ("Explain this text file for the user: summarise its main points, tone and notable details, "
                    "and suggest what they could do with it. Use only the supplied file content.")
    elif data.attachment or explicit:
        question = "Explain the screening measurements for this review and suggest one check."
    elif not data.includeSummary:
        facts = {"scope": "No dataset details shared. Suggest enabling summary totals in Dataset for questions requiring them."}
    return dict(local=local, pages=pages, facts=facts, history=history, question=wafer.scrub(question[:16000]),
                thread=data.thread or secrets.token_hex(16))


def save_exchange(dataset_id, request, data, ctx, text, status, limited=False):
    remote = status == "ok"
    message = text if remote else ctx["local"]
    if remote and "topSellerFlagCounts" in ctx["facts"]:
        message += "\n\n" + ctx["local"]
    label = "Wafer · "+wafer.MODEL if remote else "Credora · Local analysis"
    entry = dict(question=data.question, filename=data.filename if data.attachment else "",
                 answer=message, pages=ctx["pages"], aiStatus=status, label=label,
                 includeSummary=data.includeSummary, limited=limited, remote=data.engine=="wafer")
    if remote:
        entry.update(aiQuestion=ctx["question"], aiAnswer=text)
    with store(request, dataset_id, write=True) as s:
        if data.replaceId is not None:
            check_retry(latest_chat(s, ctx["thread"]), data)
            s.db.execute("DELETE FROM private_history WHERE account=? AND dataset=? AND id=?",
                         (s.account, s.id, data.replaceId))
        exchange = s.private("chat", entry, ctx["thread"])
    return dict(entry, thread=ctx["thread"], exchangeId=exchange)


@api.post("/datasets/{dataset_id}/chat")
def chat(dataset_id: int, request: Request, data: Chat):
    ctx = prepare_chat(dataset_id, request, data)
    text, status = "", "local"
    if data.engine == "wafer":
        text, status = wafer.generate("chat", ctx["facts"], ctx["question"], ctx["history"], data.concise)
    return save_exchange(dataset_id, request, data, ctx, text, status)


def reply_events(dataset_id, request, data, ctx):
    parts, status, limited = [], "local", False
    if data.engine == "wafer":
        try:
            with closing(wafer.stream_chat(ctx["facts"], ctx["question"], ctx["history"], data.concise)) as upstream:
                while True:
                    try:
                        piece = next(upstream)
                    except StopIteration as end:
                        limited = end.value == "length"
                        break
                    parts.append(piece)
                    yield dump({"text":piece})+"\n"
            if not "".join(parts).strip():
                raise wafer.StreamError("empty")
            status = "ok"
        except wafer.StreamError as exc:
            if parts:
                yield dump({"error":"interrupted"})+"\n"
                return
            # Preserve the local answer and make a failed Wafer request visible.
            status = str(exc)
    try:
        result = save_exchange(dataset_id, request, data, ctx, wafer.scrub("".join(parts).strip()), status, limited)
    except HTTPException as exc:
        yield dump({"error":"login" if exc.status_code == 401 else "changed"})+"\n"
        return
    except sqlite3.Error:
        yield dump({"error":"save"})+"\n"
        return
    yield dump({"done":True, **{k:result[k] for k in ("thread","exchangeId","answer","label","aiStatus","pages","limited")}})+"\n"


@api.post("/datasets/{dataset_id}/chat/stream")
def stream_chat(dataset_id: int, request: Request, data: Chat):
    ctx = prepare_chat(dataset_id, request, data)
    return StreamingResponse(reply_events(dataset_id, request, data, ctx),
                             media_type="application/x-ndjson",
                             headers={"Cache-Control":"no-store", "Content-Encoding":"identity",
                                      "X-Accel-Buffering":"no"})


@api.delete("/datasets/{dataset_id}/chat/{thread}")
def delete_chat(dataset_id: int, thread: str, request: Request):
    if not re.fullmatch(r"[a-f0-9]{1,32}", thread):
        problem(422, "Invalid conversation.")
    with store(request, dataset_id, write=True) as s:
        removed = s.db.execute("""DELETE FROM private_history
            WHERE account=? AND dataset=? AND kind='chat' AND thread=?""",
            (s.account, s.id, thread)).rowcount
        return {"removed": removed}
