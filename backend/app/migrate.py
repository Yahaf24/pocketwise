"""Create or update the database tables: runs each file in backend/migrations/ once, in order.

Railway runs it before each release (its Pre-deploy Command setting). If it fails, nothing is changed and the release stops.
By hand, from backend/ with DATABASE_URL set (or in .env):  python -m app.migrate
"""
import os
from pathlib import Path

import psycopg

MIGRATIONS = Path(__file__).resolve().parent.parent / "migrations"


def migrate(database_url: str) -> list[str]:
    """Apply the missing migrations in one transaction; returns their names."""
    done = []
    with psycopg.connect(database_url, connect_timeout=10) as conn:
        conn.execute("set local lock_timeout = '20s'")  # stop instead of holding up the live site
        conn.execute("select pg_advisory_xact_lock(55312)")  # two releases at once wait in line
        conn.execute("create table if not exists schema_migrations (name text primary key)")
        applied = {row[0] for row in conn.execute("select name from schema_migrations")}
        for path in sorted(MIGRATIONS.glob("*.sql")):
            if path.name not in applied:
                conn.execute(path.read_text(encoding="utf-8"))
                conn.execute("insert into schema_migrations values (%s)", (path.name,))
                done.append(path.name)
    return done


if __name__ == "__main__":
    from dotenv import load_dotenv

    load_dotenv()
    print("Applied:", ", ".join(migrate(os.environ["DATABASE_URL"])) or "nothing new")
