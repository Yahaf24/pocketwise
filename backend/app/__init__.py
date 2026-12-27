"""PocketWise server: serves frontend/ and the accounts API (docs/NEON-SERVER-PLAN.md).

The server only checks and stores data. Budget calculations stay in the browser (D8).
"""
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlsplit

import psycopg
from flask import Flask, jsonify, request
from psycopg.rows import dict_row
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix

from pocketwise_engine.validation import ValidationError

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
mimetypes.add_type("text/javascript", ".js")  # some Windows setups say text/plain, which breaks JS modules
mimetypes.add_type("application/manifest+json", ".webmanifest")


class ApiError(Exception):
    """An expected problem. `code` is a stable word that the browser turns into a Hebrew message."""

    def __init__(self, status: int, code: str):
        super().__init__(code)
        self.status = status
        self.code = code


def _real_address(wsgi_app):
    def wrapped(environ, start_response):
        environ["REMOTE_ADDR"] = environ.get("HTTP_X_REAL_IP") or environ.get("REMOTE_ADDR", "")
        return wsgi_app(environ, start_response)
    return wrapped


def create_app(database_url: str | None = None, cookie_secure: bool = True, trust_proxy: bool | None = None) -> Flask:
    app = Flask(__name__, static_folder=str(FRONTEND), static_url_path="")
    app.config.update(
        DATABASE_URL=database_url or os.environ["DATABASE_URL"],
        COOKIE_SECURE=cookie_secure,
        MAX_CONTENT_LENGTH=64 * 1024,  # room for copying a whole guest budget at once
    )
    # Behind Railway's proxy the visitor's address arrives in X-Real-IP, and the site's own address in X-Forwarded-Host.
    # Trusted only when TRUST_PROXY=1, because without a proxy anyone could fake them.
    if trust_proxy if trust_proxy is not None else os.environ.get("TRUST_PROXY") == "1":
        app.wsgi_app = _real_address(ProxyFix(app.wsgi_app, x_for=0, x_proto=1, x_host=1))

    from . import accounts, budget, reminders
    app.register_blueprint(accounts.bp)
    app.register_blueprint(budget.bp)
    app.register_blueprint(reminders.bp)
    if os.environ.get("VAPID_PRIVATE_KEY"):
        reminders.start(app)

    @app.get("/")
    def home():
        return app.send_static_file("index.html")

    @app.before_request
    def only_our_own_pages_may_change_data():
        if not request.path.startswith("/api/") or request.method in ("GET", "HEAD", "OPTIONS"):
            return
        origin = request.headers.get("Origin")
        if origin is not None and urlsplit(origin).netloc != request.host:
            raise ApiError(403, "forbidden")
        if not request.is_json:
            raise ApiError(415, "json_required")

    @app.after_request
    def headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.errorhandler(ApiError)
    def api_error(e):
        return jsonify(error=e.code), e.status

    @app.errorhandler(ValidationError)
    def invalid_input(e):
        return jsonify(error="invalid_input", field=e.field), 400

    @app.errorhandler(psycopg.OperationalError)
    def database_unavailable(e):
        app.logger.error("Database unavailable: %s", type(e).__name__)  # never log the address or password
        return jsonify(error="unavailable"), 503

    @app.errorhandler(HTTPException)
    def http_error(e):
        if request.path.startswith("/api/"):
            return jsonify(error=e.name.lower().replace(" ", "_")), e.code
        return e

    return app


def connect():
    """One database connection for a `with` block: commits at the end, rolls back on an error."""
    from flask import current_app

    # prepare_threshold=None: Neon's pooled address doesn't keep prepared statements between transactions.
    return psycopg.connect(current_app.config["DATABASE_URL"], row_factory=dict_row, prepare_threshold=None,
                           connect_timeout=10)


def json_body() -> dict:
    body = request.get_json()
    if not isinstance(body, dict):
        raise ApiError(400, "bad_request")
    return body
