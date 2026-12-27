"""Checks for the Supabase accounts feature (D12).

The database itself can't run here, so these tests read the migration and check the security rules are
there; supabase/tests/rls_test.sql checks them for real inside Supabase. The JS account tests are run too.
"""
import base64
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
MIGRATIONS = sorted((ROOT / "supabase" / "migrations").glob("*.sql"))
RAW_SQL = re.sub(r"--[^\n]*", "", "\n".join(p.read_text(encoding="utf-8") for p in MIGRATIONS).lower())  # no comments
SQL = re.sub(r"\s+", " ", RAW_SQL)  # one space everywhere, so checks don't depend on line breaks
USER_TABLES = ["profiles", "budgets", "expenses", "goals"]


def test_migration_exists():
    assert MIGRATIONS


@pytest.mark.parametrize("table", USER_TABLES)
def test_row_level_security_is_on(table):
    assert f"alter table public.{table} enable row level security" in SQL


@pytest.mark.parametrize("table", USER_TABLES)
def test_every_policy_is_limited_to_the_signed_in_user(table):
    policies = re.findall(rf"create policy [^;]*? on public\.{table} [^;]*;", SQL, flags=re.S)
    assert policies, f"{table} has no policies"
    key = "id" if table == "profiles" else "user_id"
    for p in policies:
        assert "to authenticated" in p, p
        assert f"(select auth.uid()) = {key}" in p, p
        assert "using (true)" not in p and "check (true)" not in p, p


@pytest.mark.parametrize("table", ["budgets", "expenses", "goals"])
def test_user_can_read_write_and_delete_own_rows(table):
    for action in ("select", "insert", "update", "delete"):
        assert re.search(rf"on public\.{table} for {action} to authenticated", SQL), f"{table}: no {action} policy"


def test_anonymous_visitors_get_nothing():
    assert "revoke all on public.profiles, public.budgets, public.expenses, public.goals from anon" in SQL


def test_signed_in_users_get_table_access():
    """Without grants every query fails with 'permission denied' (found when running rls_test.sql)."""
    assert "grant select, insert, update, delete on public.budgets, public.expenses, public.goals to authenticated" in SQL
    assert "grant select on public.profiles to authenticated" in SQL
    assert "grant update (username, currency) on public.profiles to authenticated" in SQL


def test_money_columns_are_integer_agorot():
    money = re.findall(r"^\s*(\w+_agorot)\s+(\w+)", RAW_SQL, flags=re.M)
    assert money
    for name, kind in money:
        assert kind == "bigint", f"{name} is {kind}"
    assert "numeric" not in SQL and "float" not in SQL and "real " not in SQL


def test_one_goal_per_user():
    goals = SQL.split("create table public.goals", 1)[1].split(");", 1)[0]
    assert "user_id" in goals and "primary key" in goals.split("user_id", 1)[1].split(",", 1)[0]


def test_profile_trigger_is_locked_down():
    assert "security definer" in SQL and "set search_path = ''" in SQL
    assert "after insert on auth.users" in SQL


def test_no_secret_key_in_the_frontend():
    """Only the public anon key may be in the browser code; the secret (service_role) key bypasses RLS."""
    for f in (ROOT / "frontend").rglob("*"):
        if f.suffix in {".js", ".html", ".css"}:
            assert "sb_secret_" not in f.read_text(encoding="utf-8"), f
    config = (ROOT / "frontend" / "js" / "supabase-config.js").read_text(encoding="utf-8")
    for value in re.findall(r'^export const \w+ = "([^"]*)";', config, flags=re.M):
        if value.startswith("eyJ"):  # legacy JWT key: its payload says which role it is
            payload = value.split(".")[1]
            role = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["role"]
            assert role == "anon", "the service_role key must never be in the frontend"


def test_username_rule_matches_between_database_and_browser():
    js = (ROOT / "frontend" / "js" / "auth-validation.js").read_text(encoding="utf-8")
    assert "{3,30}" in js and "{3,30}" in SQL


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js not installed")
def test_js_account_tests_pass():
    files = sorted(str(p) for p in (ROOT / "tests" / "js").glob("*.test.js"))  # Node 22 doesn't accept a folder
    assert files
    r = subprocess.run(["node", "--test", *files], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-2000:]
