"""Forgot my password (D27): a one-time link by email, good for 30 minutes.

The answer never says whether an account exists: it is the same and just as quick, and the looking up and
sending happen afterwards.
"""
import logging
import secrets
import threading
from datetime import timedelta

from flask import Blueprint, current_app, jsonify, request
from werkzeug.security import generate_password_hash

from . import ApiError, connect, json_body
from .accounts import EMAIL, FAILURE_WINDOW, _check_new_password, _hash, _text

bp = Blueprint("reset", __name__, url_prefix="/api")
log = logging.getLogger(__name__)
LINK_LIFETIME = timedelta(minutes=30)

MESSAGES = {
    "he": ("איפוס הסיסמה ב-PocketWise",
           "שלום,\n\nביקשתם לאפס את הסיסמה ב-PocketWise. לבחירת סיסמה חדשה:\n{link}\n\n"
           "הקישור פועל פעם אחת, למשך 30 דקות.\nאם לא ביקשתם, אפשר להתעלם מההודעה. הסיסמה לא השתנתה."),
    "ar": ("إعادة تعيين كلمة المرور في PocketWise",
           "مرحباً،\n\nطلبتم إعادة تعيين كلمة المرور في PocketWise. لاختيار كلمة مرور جديدة:\n{link}\n\n"
           "الرابط يعمل مرة واحدة ولمدة 30 دقيقة.\nإن لم تطلبوا ذلك فتجاهلوا الرسالة. كلمة المرور لم تتغير."),
    "en": ("Reset your PocketWise password",
           "Hello,\n\nYou asked to reset your PocketWise password. To choose a new one:\n{link}\n\n"
           "The link works once, for 30 minutes.\nIf you didn't ask, ignore this message. Your password hasn't changed."),
}


def _configured() -> bool:
    return bool(current_app.config.get("SEND_MAIL") and current_app.config.get("PUBLIC_URL"))


def _limit(conn, *limits: tuple[str, int]) -> None:
    """At most `maximum` requests per key in FAILURE_WINDOW, counted the same whether or not an account exists."""
    keys = [(_hash(name), maximum) for name, maximum in limits]
    for key, _ in sorted(keys):
        conn.execute("select pg_advisory_xact_lock(hashtextextended(%s, 0))", (key,))
    conn.execute("delete from login_attempts where attempted_at <= now() - %s", (FAILURE_WINDOW,))
    for key, maximum in keys:
        if conn.execute("select count(*) as n from login_attempts where key_hash = %s", (key,)).fetchone()["n"] >= maximum:
            raise ApiError(429, "too_many_attempts")
    for key, _ in keys:
        conn.execute("insert into login_attempts (key_hash) values (%s)", (key,))


def _send_link(app, email: str, language: str) -> None:
    with app.app_context():
        try:
            token = secrets.token_urlsafe(32)
            with connect() as conn:
                user = conn.execute("select id, email from users where lower(email) = lower(%s) for update",
                                    (email,)).fetchone()
                if user is None:
                    return
                # Only the newest link works.
                conn.execute("delete from password_resets where user_id = %s or expires_at <= now()", (user["id"],))
                conn.execute("insert into password_resets (token_hash, user_id, expires_at) values (%s, %s, now() + %s)",
                             (_hash(token), user["id"], LINK_LIFETIME))
            # The token is after "#", which browsers never send to a server, so it stays out of access logs.
            link = f"{app.config['PUBLIC_URL']}/auth/reset-password.html#token={token}"
            subject, text = MESSAGES[language]
            app.config["SEND_MAIL"](user["email"], subject, text.format(link=link))
        except Exception as e:  # the visitor already got the answer; never log the address or the link
            log.error("Password reset email failed: %s", type(e).__name__)


def _later(app, *args) -> None:
    threading.Thread(target=_send_link, args=(app, *args), daemon=True).start()


@bp.get("/password-reset")
def available():
    return jsonify(available=_configured())


@bp.post("/password-reset")
def request_reset():
    body = json_body()
    email, language = _text(body, "email").strip(), body.get("lang")
    if not _configured():
        raise ApiError(503, "reset_unavailable")
    if len(email) > 254 or not EMAIL.fullmatch(email):
        raise ApiError(400, "invalid_input")
    with connect() as conn:
        address = request.remote_addr
        _limit(conn, (f"reset|{email.lower()}|{address}", 3), (f"reset-mail|{email.lower()}", 5), (f"reset-ip|{address}", 10))
    run = current_app.config.get("RUN_LATER") or _later
    run(current_app._get_current_object(), email, language if language in MESSAGES else "he")
    return jsonify(ok=True)


@bp.post("/password-reset/confirm")
def confirm_reset():
    body = json_body()
    token, new_password = _text(body, "token"), _text(body, "newPassword")
    _check_new_password(new_password, "newPassword")
    password_hash = generate_password_hash(new_password)
    with connect() as conn:
        # Removing it and using it are one step, so two clicks can't both succeed.
        row = conn.execute("delete from password_resets where token_hash = %s and expires_at > now() returning user_id",
                           (_hash(token),)).fetchone()
        if row is None:
            raise ApiError(400, "reset_invalid")
        conn.execute("update users set password_hash = %s where id = %s", (password_hash, row["user_id"]))
        conn.execute("delete from sessions where user_id = %s", (row["user_id"],))
        conn.execute("delete from password_resets where user_id = %s", (row["user_id"],))
    return jsonify(ok=True)
