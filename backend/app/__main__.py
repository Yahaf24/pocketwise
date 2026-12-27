"""Run PocketWise on this computer:  python -m app   (from backend/), then open http://localhost:8000

Uses DATABASE_URL from .env if there is one. Otherwise it starts a small Postgres on this computer
(package pgserver) with its data in .localdb/dev, so nothing online is needed.
"""
import os
from pathlib import Path

from dotenv import load_dotenv

from . import create_app
from .migrate import migrate

load_dotenv()
url = os.environ.get("DATABASE_URL")
if not url:
    import pgserver

    data = Path(__file__).resolve().parents[2] / ".localdb" / "dev"
    data.mkdir(parents=True, exist_ok=True)
    server = pgserver.get_server(data)
    url = server.get_uri()
    migrate(url)
    print("Using a local database in .localdb/dev (no DATABASE_URL set)")
create_app(url, cookie_secure=False).run(host="127.0.0.1", port=int(os.environ.get("PORT", 8000)))
