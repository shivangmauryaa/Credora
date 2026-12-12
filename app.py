import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import time
from contextlib import asynccontextmanager, closing
from html import escape
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response
from pydantic import BaseModel, Field, SecretStr
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.trustedhost import TrustedHostMiddleware

ROOT = Path(__file__).resolve().parent
DATABASE = Path(os.getenv("CREDORA_DB", ROOT / "credora.sqlite3"))
COOKIE = "credora_session"
DAY = 86400


def connect():
    db = sqlite3.connect(DATABASE, timeout=10)
    db.execute("PRAGMA foreign_keys = ON")
    db.row_factory = sqlite3.Row
    return db


@asynccontextmanager
async def lifespan(app):
    with closing(connect()) as db, db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
                role TEXT NOT NULL, salt BLOB NOT NULL, password_hash BLOB NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                digest BLOB PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
                expires INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
        """)
    yield


app = FastAPI(title="Credora", lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "[::1]"])


@app.middleware("http")
async def same_origin(request: Request, call_next):
    if request.method == "POST":
        origin = request.headers.get("origin")
        if origin and origin != f"{request.url.scheme}://{request.url.netloc}":
            return Response(status_code=403)
    return await call_next(request)


class Login(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: SecretStr = Field(min_length=1, max_length=256)
    remember: bool = False


class Signup(Login):
    name: str = Field(min_length=2, max_length=100)
    agree_terms: Literal[True]


def hash_password(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=32768, r=8, p=1,
                          maxmem=64 * 1024 * 1024, dklen=32)


def digest(token):
    return hashlib.sha256(token.encode()).digest()


def new_session(db, user_id, remember, request):
    token = secrets.token_urlsafe(32)
    lifetime = 30 * DAY if remember else DAY
    now = int(time.time())
    db.execute("DELETE FROM sessions WHERE expires <= ? OR digest = ?",
               (now, digest(request.cookies.get(COOKIE, ""))))
    db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (digest(token), user_id, now + lifetime))
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    response.set_cookie(COOKIE, token, max_age=lifetime if remember else None, httponly=True,
                        samesite="lax", secure=request.url.scheme == "https")
    return response


@app.post("/api/auth/signup", status_code=204)
def signup(data: Signup, request: Request):
    name = data.name.strip()
    email = data.email.strip().casefold()
    password = data.password.get_secret_value()
    if len(name) < 2 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(password) < 8:
        raise HTTPException(422, "Enter your name, a valid email and a password of at least 8 characters.")
    salt = secrets.token_bytes(16)
    password_hash = hash_password(password, salt)
    with closing(connect()) as db, db:
        try:
            user = db.execute("INSERT INTO users(name,email,role,salt,password_hash) VALUES(?,?,?,?,?)",
                              (name, email, "Fraud Analyst", salt, password_hash))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "This email is already registered. Please log in.") from None
        return new_session(db, user.lastrowid, data.remember, request)


@app.post("/api/auth/login", status_code=204)
def login(data: Login, request: Request):
    with closing(connect()) as db, db:
        user = db.execute("SELECT * FROM users WHERE email = ?", (data.email.strip().casefold(),)).fetchone()
        candidate = hash_password(data.password.get_secret_value(), user["salt"] if user else bytes(16))
        if not user or not hmac.compare_digest(candidate, user["password_hash"]):
            raise HTTPException(401, "Email or password is incorrect.")
        return new_session(db, user["id"], data.remember, request)


def current_user(request):
    token = request.cookies.get(COOKIE)
    if token:
        with closing(connect()) as db:
            return db.execute("""
                SELECT name,email,role FROM users JOIN sessions ON sessions.user_id = users.id
                WHERE sessions.digest = ? AND sessions.expires > ?
            """, (digest(token), int(time.time()))).fetchone()


@app.post("/api/auth/logout")
def logout(request: Request):
    with closing(connect()) as db, db:
        db.execute("DELETE FROM sessions WHERE digest = ?", (digest(request.cookies.get(COOKIE, "")),))
    response = RedirectResponse("/sign-in", status_code=303)
    response.delete_cookie(COOKIE)
    return response


@app.get("/dashboard")
def dashboard(request: Request):
    user = current_user(request)
    headers = {"Cache-Control": "no-store"}
    if not user:
        return RedirectResponse("/sign-in", status_code=303, headers=headers)
    template = (ROOT / "dashboard.html").read_text(encoding="utf-8")
    profile = dict(user)
    parts = profile["name"].split()
    profile["first_name"] = parts[0]
    profile["initials"] = (parts[0][0] + (parts[-1][0] if len(parts) > 1 else "")).upper()
    html = re.sub(r"\{\{user\.(\w+)\}\}", lambda match: escape(profile[match[1]]), template)
    return HTMLResponse(html, headers=headers)


@app.get("/sign-in")
@app.get("/sign-in.html", include_in_schema=False)
def sign_in_page(request: Request):
    if current_user(request):
        return RedirectResponse("/dashboard", status_code=303, headers={"Cache-Control": "no-store"})
    return FileResponse(ROOT / "sign-in.html", headers={"Cache-Control": "no-store"})


@app.get("/")
@app.get("/index.html", include_in_schema=False)
def intro():
    return FileResponse(ROOT / "index.html")


@app.get("/home")
@app.get("/home.html", include_in_schema=False)
def home():
    return FileResponse(ROOT / "home.html")


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc: StarletteHTTPException):
    if exc.status_code == 404 and not request.url.path.startswith("/api/"):
        return FileResponse(ROOT / "404.html", status_code=404)
    return await http_exception_handler(request, exc)


@app.exception_handler(RequestValidationError)
async def invalid_fields(request: Request, exc: RequestValidationError):
    return JSONResponse({"detail": "Please check the form values and try again."}, status_code=422)


@app.get("/link", response_class=HTMLResponse)
def product_checker():
    return FileResponse(ROOT / "link.html")
