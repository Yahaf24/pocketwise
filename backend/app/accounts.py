"""Sign-up, login, logout, the current user, and deleting an account."""
import hashlib
import re
import secrets
from datetime import timedelta

import psycopg
from flask import Blueprint, current_app, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

from pocketwise_engine.validation import ValidationError

from . import ApiError, connect, json_body

bp = Blueprint("accounts", __name__, url_prefix="/api")

COOKIE = "pocketwise_session"
SESSION_LENGTH = timedelta(days=30)
MAX_FAILURES = 5
FAILURE_WINDOW = timedelta(minutes=15)

# The same rules as frontend/js/auth-validation.js.
USERNAME = re.compile(r"[A-Za-z0-9_.\u05D0-\u05EA-]{3,30}")
EMAIL = re.compile(r"[^\s@\x00]+@[^\s@\x00]+\.[^\s@\x00]+")
PASSWORD_MIN, PASSWORD_MAX = 8, 72

# Checked when the email is unknown, so the reply takes as long as for a real account.
NO_ACCOUNT_HASH = generate_password_hash(secrets.token_urlsafe(16))


def _text(body: dict, field: str) -> str:
    value = body.get(field)
    if not isinstance(value, str):
        raise ValidationError(field, "text is required")
    return value


def _check_new_password(password: str, field: str) -> None:
    if not PASSWORD_MIN <= len(password) <= PASSWORD_MAX:
        raise ValidationError(field, "8-72 characters")


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def current_user(conn) -> dict | None:
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    return conn.execute(
        "select u.id, u.username, u.email, u.currency from sessions s join users u on u.id = s.user_id"
        " where s.token_hash = %s and s.expires_at > now()", (_hash(token),)).fetchone()


def require_user(conn) -> dict:
    user = current_user(conn)
    if user is None:
        raise ApiError(401, "login_required")
    return user


def _public(user: dict) -> dict:
    return {"username": user["username"], "email": user["email"], "currency": user["currency"]}


def _end_session(conn) -> None:
    token = request.cookies.get(COOKIE)
    if token:
        conn.execute("delete from sessions where token_hash = %s", (_hash(token),))


def _start_session(conn, user: dict):
    """Always a new token, so a token planted before login is useless afterwards."""
    _end_session(conn)
    conn.execute("delete from sessions where expires_at <= now()")
    token = secrets.token_urlsafe(32)
    conn.execute("insert into sessions (token_hash, user_id, expires_at) values (%s, %s, now() + %s)",
                 (_hash(token), user["id"], SESSION_LENGTH))
    response = jsonify(user=_public(user))
    response.set_cookie(COOKIE, token, max_age=SESSION_LENGTH, httponly=True, samesite="Lax",
                        secure=current_app.config["COOKIE_SECURE"])
    return response


def _password_is_right(conn, email: str, password_hash: str | None, password: str) -> bool:
    """Check a password, allowing MAX_FAILURES mistakes per email and network in FAILURE_WINDOW."""
    key = _hash(f"{email.lower()}|{request.remote_addr}")
    conn.execute("select pg_advisory_xact_lock(hashtextextended(%s, 0))", (key,))  # parallel guesses wait in line
    conn.execute("delete from login_attempts where attempted_at <= now() - %s", (FAILURE_WINDOW,))
    failures = conn.execute("select count(*) as n from login_attempts where key_hash = %s", (key,)).fetchone()["n"]
    if failures >= MAX_FAILURES:
        raise ApiError(429, "too_many_attempts")
    right = check_password_hash(password_hash or NO_ACCOUNT_HASH, password) and password_hash is not None
    if right:
        conn.execute("delete from login_attempts where key_hash = %s", (key,))
    else:
        conn.execute("insert into login_attempts (key_hash) values (%s)", (key,))
    return right


@bp.post("/signup")
def signup():
    body = json_body()
    username, email, password = _text(body, "username").strip(), _text(body, "email").strip(), _text(body, "password")
    if not USERNAME.fullmatch(username):
        raise ValidationError("username", "3-30 letters, digits, . _ -")
    if len(email) > 254 or not EMAIL.fullmatch(email):
        raise ValidationError("email", "not a valid email")
    _check_new_password(password, "password")
    password_hash = generate_password_hash(password)
    try:
        with connect() as conn:
            user = conn.execute(
                "insert into users (username, email, password_hash) values (%s, %s, %s)"
                " returning id, username, email, currency", (username, email, password_hash)).fetchone()
            response = _start_session(conn, user)
    except psycopg.errors.UniqueViolation as e:
        taken = "username_taken" if e.diag.constraint_name == "users_username_unique" else "email_taken"
        raise ApiError(409, taken) from None
    return response, 201


@bp.post("/login")
def login():
    body = json_body()
    email, password = _text(body, "email").strip(), _text(body, "password")
    if not EMAIL.fullmatch(email) or len(password) > PASSWORD_MAX:
        raise ApiError(401, "invalid_credentials")
    with connect() as conn:
        user = conn.execute("select id, username, email, currency, password_hash from users"
                            " where lower(email) = lower(%s)", (email,)).fetchone()
        if _password_is_right(conn, email, user and user["password_hash"], password):
            return _start_session(conn, user)
    # Outside the block, so the failed attempt is saved.
    raise ApiError(401, "invalid_credentials")


@bp.post("/logout")
def logout():
    with connect() as conn:
        _end_session(conn)
    response = jsonify(ok=True)
    response.delete_cookie(COOKIE)
    return response


@bp.get("/me")
def me():
    """The logged-in user, or null. The browser also uses this to see whether accounts exist on this site."""
    if not request.cookies.get(COOKIE):
        return jsonify(user=None)
    with connect() as conn:
        user = current_user(conn)
    return jsonify(user=user and _public(user))


@bp.post("/password")
def change_password():
    """Needs the current password. Every other browser is logged out; this one gets a new session."""
    body = json_body()
    password, new_password = _text(body, "password"), _text(body, "newPassword")
    _check_new_password(new_password, "newPassword")
    with connect() as conn:
        user = require_user(conn)
        stored = conn.execute("select password_hash from users where id = %s", (user["id"],)).fetchone()
        if _password_is_right(conn, user["email"], stored["password_hash"], password[:PASSWORD_MAX + 1]):
            conn.execute("update users set password_hash = %s where id = %s",
                         (generate_password_hash(new_password), user["id"]))
            conn.execute("delete from sessions where user_id = %s", (user["id"],))
            conn.execute("delete from password_resets where user_id = %s", (user["id"],))  # an old link must not undo this
            return _start_session(conn, user)
    # Outside the block, so the failed attempt is saved.
    raise ApiError(403, "wrong_password")


@bp.delete("/me")
def delete_account():
    password = _text(json_body(), "password")
    with connect() as conn:
        user = require_user(conn)
        stored = conn.execute("select password_hash from users where id = %s", (user["id"],)).fetchone()
        right = _password_is_right(conn, user["email"], stored["password_hash"], password[:PASSWORD_MAX + 1])
        if right:
            conn.execute("delete from users where id = %s", (user["id"],))  # everything else follows (cascade)
    if not right:
        raise ApiError(403, "wrong_password")
    response = jsonify(ok=True)
    response.delete_cookie(COOKIE)
    return response
