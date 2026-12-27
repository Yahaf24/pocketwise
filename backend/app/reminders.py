"""Gentle reminders by web push (docs/DECISIONS.md, D15). Only for accounts that turned them on.

The only thing kept about the user's activity is when this device last opened the app.
A reminder goes out after AWAY days without a visit, at most one every GAP days, in daytime,
and after MAX_UNANSWERED with no visit we stop until the user comes back.
Set VAPID_PRIVATE_KEY (a secret, only in the host's settings) to switch sending on.
"""
import base64
import json
import logging
import os
import threading
import time
from datetime import timedelta
from urllib.parse import urlsplit

from flask import Blueprint, jsonify

from pocketwise_engine.validation import ValidationError

from . import connect, json_body
from .accounts import require_user

bp = Blueprint("reminders", __name__, url_prefix="/api/reminders")
log = logging.getLogger(__name__)

AWAY, GAP, MAX_UNANSWERED = timedelta(days=3), timedelta(days=4), 3
DAY_HOURS = (10, 19)  # Israel time
MAX_DEVICES = 5
# The server sends a request to the address the browser gives, so only the browsers' own push services are allowed.
PUSH_HOSTS = ("fcm.googleapis.com", ".push.services.mozilla.com", ".notify.windows.com", "web.push.apple.com", ".push.apple.com")

# One message per reminder in a row: warm, no numbers, no blame, and the last one says we'll stop.
MESSAGES = {
    "he": [("התגעגענו אליכם ❤️", "מזמן לא התראינו. היעד שלכם מחכה, בלי לחץ."),
           ("צעד קטן גם נחשב ✨", "כשיתאים לכם, אפשר להמשיך לחסוך מאיפה שעצרתם."),
           ("אנחנו כאן כשתרצו", "לא נמשיך להזכיר. היעד שמור לכם לכל זמן שיתאים.")],
    "ar": [("اشتقنا إليكم ❤️", "لم نلتقِ منذ مدة. هدفكم بانتظاركم، دون أي ضغط."),
           ("الخطوة الصغيرة تُحسب أيضًا ✨", "عندما يناسبكم، يمكنكم مواصلة الادخار من حيث توقفتم."),
           ("نحن هنا متى أردتم", "لن نستمر في التذكير. هدفكم محفوظ لكم في أي وقت يناسبكم.")],
    "en": [("We missed you ❤️", "It's been a while. Your goal is waiting, no pressure."),
           ("Small steps count too ✨", "Whenever it suits you, you can carry on saving where you left off."),
           ("We're here when you like", "We won't keep reminding you. Your goal stays saved for whenever it suits you.")],
}


def allowed_endpoint(value) -> bool:
    if not isinstance(value, str) or len(value) > 1000:
        return False
    try:
        url = urlsplit(value)
        if url.scheme != "https" or url.port not in (None, 443) or url.username or url.password:
            return False
    except ValueError:
        return False
    host = url.hostname or ""
    return any(host.endswith(h) if h.startswith(".") else host == h for h in PUSH_HOSTS)


def _key(body: dict, field: str) -> str:
    keys = body.get("keys")
    value = keys.get(field) if isinstance(keys, dict) else None
    if not isinstance(value, str) or not 0 < len(value) <= 200 or not value.replace("-", "").replace("_", "").isalnum():
        raise ValidationError(field, "a push key is required")
    return value


def public_key() -> str | None:
    private = os.environ.get("VAPID_PRIVATE_KEY")
    if not private:
        return None
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
    from py_vapid import Vapid01

    point = Vapid01.from_string(private_key=private).public_key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    return base64.urlsafe_b64encode(point).rstrip(b"=").decode()


@bp.get("")
def settings():
    with connect() as conn:
        require_user(conn)
    return jsonify(key=public_key())


@bp.put("/subscription")
def subscribe():
    """Also counts as a visit: the app sends it again each time it is opened."""
    with connect() as conn:
        user = require_user(conn)
        body = json_body()
        endpoint, lang = body.get("endpoint"), body.get("lang")
        if not allowed_endpoint(endpoint):
            raise ValidationError("endpoint", "not a browser push service")
        if lang not in MESSAGES:
            raise ValidationError("lang", "he, ar or en")
        conn.execute("insert into push_subscriptions (endpoint, user_id, p256dh, auth, lang) values (%s, %s, %s, %s, %s)"
                     " on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,"
                     " auth = excluded.auth, lang = excluded.lang, last_seen_at = now(), sent_count = 0",
                     (endpoint, user["id"], _key(body, "p256dh"), _key(body, "auth"), lang))
        conn.execute("delete from push_subscriptions where user_id = %s and endpoint not in"
                     " (select endpoint from push_subscriptions where user_id = %s order by last_seen_at desc limit %s)",
                     (user["id"], user["id"], MAX_DEVICES))
    return jsonify(ok=True)


@bp.delete("/subscription")
def unsubscribe():
    with connect() as conn:
        user = require_user(conn)
        conn.execute("delete from push_subscriptions where endpoint = %s and user_id = %s",
                     (str(json_body().get("endpoint")), user["id"]))
    return jsonify(ok=True)


def claim_due(conn) -> list[dict]:
    """The devices that should get a reminder now, marked as sent in the same step so none is sent twice."""
    return conn.execute(
        "update push_subscriptions set last_sent_at = now(), sent_count = sent_count + 1 where endpoint in ("
        " select endpoint from push_subscriptions where last_seen_at <= now() - %s and sent_count < %s"
        " and (last_sent_at is null or last_sent_at <= now() - %s) for update skip locked limit 100)"
        " returning endpoint, p256dh, auth, lang, sent_count",
        (AWAY, MAX_UNANSWERED, GAP)).fetchall()


def send(row: dict, private_key: str, subject: str) -> None:
    from pywebpush import webpush

    title, body = MESSAGES[row["lang"]][row["sent_count"] - 1]
    webpush({"endpoint": row["endpoint"], "keys": {"p256dh": row["p256dh"], "auth": row["auth"]}},
            json.dumps({"title": title, "body": body, "lang": row["lang"]}),
            vapid_private_key=private_key, vapid_claims={"sub": subject}, ttl=86400, timeout=10)


def run_once(app) -> None:
    from pywebpush import WebPushException

    private, subject = os.environ["VAPID_PRIVATE_KEY"], os.environ.get("VAPID_SUBJECT", "https://github.com/Yahaf24/pocketwise")
    with app.app_context():
        with connect() as conn:
            hour = conn.execute("select extract(hour from now() at time zone 'Asia/Jerusalem') as h").fetchone()["h"]
            due = claim_due(conn) if DAY_HOURS[0] <= hour < DAY_HOURS[1] else []
        for row in due:
            try:
                send(row, private, subject)
            except WebPushException as e:
                if e.response is not None and e.response.status_code in (404, 410):  # the browser dropped it
                    with connect() as conn:
                        conn.execute("delete from push_subscriptions where endpoint = %s", (row["endpoint"],))
                else:
                    log.warning("A reminder was not sent: %s", type(e).__name__)  # never log the address or keys
            except Exception as e:
                log.warning("A reminder was not sent: %s", type(e).__name__)


def start(app, every_seconds: int = 3600) -> None:
    """Check once an hour, inside the server itself, so no extra service is needed."""
    def loop():
        while True:
            time.sleep(every_seconds)
            try:
                run_once(app)
            except Exception as e:
                log.warning("Reminder check failed: %s", type(e).__name__)

    threading.Thread(target=loop, name="reminders", daemon=True).start()
