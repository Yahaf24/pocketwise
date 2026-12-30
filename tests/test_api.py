"""Tests for the accounts server (docs/NEON-SERVER-PLAN.md).

They use a real Postgres that runs only on this computer (package pgserver, data in .localdb/test), never Neon:
the database address is not configurable here on purpose, because every test empties the tables.
"""
import os
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import psycopg
import pytest

pgserver = pytest.importorskip("pgserver", reason="run: pip install -r requirements-dev.txt")

from app import create_app, reset  # noqa: E402
from app.migrate import MIGRATIONS, migrate  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RAHAF = {"username": "rahaf_test", "email": "rahaf@example.com", "password": "correct-horse"}
DANIA = {"username": "דניה", "email": "dania@example.com", "password": "battery-staple"}
RENT = {"name": "שכר דירה", "amount": 220000, "kind": "essential"}
SAVING = {"id": "11111111-1111-4111-8111-111111111111", "amount": 20050, "date": "2026-12-27"}
PLAN = {"monthly": 75000, "start": "2026-12-27", "target": 600000, "deadline": "2027-08-27"}
GOAL = {"name": "מחשב", "target": 600000, "initialSaved": 5000, "deadline": "2027-06-20"}


@pytest.fixture(scope="session")
def db_url():
    # TEST_PART=2 gives a second run its own local folder, so two halves can run at the same time.
    part = os.environ.get("TEST_PART", "")
    assert re.fullmatch(r"\d?", part), "TEST_PART is one digit"
    data = ROOT / ".localdb" / f"test{part}"
    data.mkdir(parents=True, exist_ok=True)
    server = pgserver.get_server(data)
    url = server.get_uri()
    with psycopg.connect(url) as conn:
        conn.execute("drop schema public cascade; create schema public")
    assert migrate(url) == ["001_accounts.sql", "002_contributions.sql", "003_plans.sql", "005_categories.sql", "006_gifts.sql", "007_more_categories.sql", "008_one_time_expenses.sql", "009_category_settings.sql", "010_monthly_history.sql", "011_multiple_goals.sql", "012_wishlist.sql", "013_challenges.sql", "014_password_resets.sql", "015_income_sources.sql", "016_expense_due_day.sql"]
    assert migrate(url) == [], "running the migration again must change nothing"
    yield url
    server.cleanup()


@pytest.fixture
def sql(db_url):
    with psycopg.connect(db_url, autocommit=True) as conn:
        conn.execute("delete from users")  # sessions and budget data follow (cascade); faster than truncate
        conn.execute("delete from login_attempts")
        yield lambda query, *args: conn.execute(query, args)


@pytest.fixture
def app(db_url, sql):
    return create_app(db_url, trust_proxy=False)


@pytest.fixture
def new_browser(app):
    """Each call is a separate browser with its own cookies. https, because the cookie is Secure."""
    def make():
        client = app.test_client()
        client.environ_base["wsgi.url_scheme"] = "https"
        return client
    return make


@pytest.fixture
def browser(new_browser):
    return new_browser()


@pytest.fixture
def rahaf(browser):
    assert browser.post("/api/signup", json=RAHAF).status_code == 201
    return browser


def login(client, person, **changes):
    return client.post("/api/login", json={"email": person["email"], "password": person["password"], **changes})


# ---------- sign-up ----------
def test_signup_logs_in_and_never_returns_the_password(browser):
    r = browser.post("/api/signup", json=RAHAF)
    assert r.status_code == 201
    assert r.json == {"user": {"username": "rahaf_test", "email": "rahaf@example.com", "currency": "ILS"}}
    assert browser.get("/api/me").json == r.json


def test_password_and_session_token_are_stored_only_as_hashes(rahaf, sql):
    stored = sql("select password_hash from users").fetchone()[0]
    assert stored.startswith("scrypt:") and RAHAF["password"] not in stored
    assert sql("select token_hash from sessions").fetchone()[0] != rahaf.get_cookie("pocketwise_session").value


def test_session_cookie_is_protected(browser):
    cookie = browser.post("/api/signup", json=RAHAF).headers["Set-Cookie"]
    assert "HttpOnly" in cookie and "Secure" in cookie and "SameSite=Lax" in cookie


@pytest.mark.parametrize("change, code", [
    ({"email": "other@example.com", "username": "RAHAF_TEST"}, "username_taken"),
    ({"email": "RAHAF@example.com", "username": "someone"}, "email_taken"),
])
def test_username_and_email_are_unique_ignoring_case(rahaf, new_browser, change, code):
    r = new_browser().post("/api/signup", json={**RAHAF, **change})
    assert (r.status_code, r.json) == (409, {"error": code})


@pytest.mark.parametrize("field, value", [
    ("username", "ab"), ("username", "a" * 31), ("username", "has space"), ("username", "<b>x</b>"), ("username", 5),
    ("email", "no-at-sign"), ("email", "a@b"), ("email", "a\x00@b.co"), ("email", None), ("email", "a" * 250 + "@b.co"),
    ("password", "short12"), ("password", "x" * 73), ("password", None),
])
def test_signup_rejects_bad_input(browser, sql, field, value):
    r = browser.post("/api/signup", json={**RAHAF, field: value})
    assert (r.status_code, r.json) == (400, {"error": "invalid_input", "field": field})
    assert sql("select count(*) from users").fetchone()[0] == 0


# ---------- login, logout, sessions ----------
def test_login_works_from_another_browser(rahaf, new_browser):
    other = new_browser()
    assert other.get("/api/me").json == {"user": None}
    assert login(other, RAHAF, email=" RAHAF@Example.com ").status_code == 200
    assert other.get("/api/me").json["user"]["username"] == "rahaf_test"


def test_wrong_password_and_unknown_email_look_the_same(rahaf, new_browser):
    wrong = login(new_browser(), RAHAF, password="wrong-password")
    unknown = login(new_browser(), DANIA)
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json == unknown.json == {"error": "invalid_credentials"}


def test_five_failures_block_even_the_right_password_until_time_passes(rahaf, new_browser, sql):
    b = new_browser()
    assert [login(b, RAHAF, password="wrong-password").status_code for _ in range(5)] == [401] * 5
    assert login(b, RAHAF).status_code == 429
    sql("update login_attempts set attempted_at = attempted_at - interval '16 minutes'")
    assert login(b, RAHAF).status_code == 200


def test_the_limit_does_not_lock_out_other_people(rahaf, new_browser):
    assert new_browser().post("/api/signup", json=DANIA).status_code == 201
    for _ in range(6):
        login(new_browser(), RAHAF, password="wrong-password")
    assert login(new_browser(), DANIA).status_code == 200


def test_a_faked_address_header_does_not_avoid_the_limit(rahaf, new_browser):
    b = new_browser()
    codes = [b.post("/api/login", json={"email": RAHAF["email"], "password": "wrong-password"},
                    headers={"X-Forwarded-For": f"10.0.0.{i}"}).status_code for i in range(6)]
    assert codes[-1] == 429


def test_logout_ends_the_session_on_the_server_too(rahaf):
    token = rahaf.get_cookie("pocketwise_session").value
    assert rahaf.post("/api/logout", json={}).status_code == 200
    rahaf.set_cookie("pocketwise_session", token, secure=True)
    assert rahaf.get("/api/me").json == {"user": None}
    assert rahaf.get("/api/income").status_code == 401


def test_expired_or_invented_session_is_not_accepted(rahaf, sql):
    sql("update sessions set expires_at = now() - interval '1 second'")
    assert rahaf.get("/api/me").json == {"user": None}
    rahaf.set_cookie("pocketwise_session", "invented", secure=True)
    assert rahaf.get("/api/goal").status_code == 401


def test_login_replaces_the_old_session(rahaf, sql):
    old = rahaf.get_cookie("pocketwise_session").value
    login(rahaf, RAHAF)
    assert rahaf.get_cookie("pocketwise_session").value != old
    assert sql("select count(*) from sessions").fetchone()[0] == 1


# ---------- requests from other sites ----------
def test_other_sites_cannot_change_data(rahaf):
    for origin in ("https://evil.example", "null"):
        assert rahaf.put("/api/income", json={"income": 1}, headers={"Origin": origin}).status_code == 403
    assert rahaf.put("/api/income", json={"income": 1}, headers={"Origin": "https://localhost"}).status_code == 200


def test_only_json_is_accepted(rahaf):
    assert rahaf.post("/api/logout", data="x=1").status_code == 415
    assert rahaf.put("/api/income", data="{broken", content_type="application/json").json == {"error": "bad_request"}
    assert rahaf.put("/api/income", json=[1]).json == {"error": "bad_request"}


# ---------- budget data ----------
def test_a_new_account_is_empty(rahaf):
    assert rahaf.get("/api/income").json == {"income": 0}
    assert rahaf.get("/api/expenses").json == {"expenses": []}
    assert rahaf.get("/api/goal").json == {"goal": None}


def test_data_is_saved_and_comes_back_in_another_browser(rahaf, new_browser):
    rahaf.put("/api/income", json={"income": 1})
    rahaf.put("/api/income", json={"income": 430000})
    added = rahaf.post("/api/expenses", json=RENT)
    assert added.status_code == 201
    rahaf.put("/api/goal", json={**GOAL, "name": "old"})
    rahaf.put("/api/goal", json=GOAL)

    other = new_browser()
    login(other, RAHAF)
    assert other.get("/api/income").json == {"income": 430000}
    assert other.get("/api/expenses").json == {"expenses": [{"id": added.json["expense"]["id"], **RENT, "category": "other"}]}
    assert other.get("/api/goal").json == {"goal": GOAL}, "one goal per user: the second replaced the first"


def test_remove_expense(rahaf):
    expense_id = rahaf.post("/api/expenses", json=RENT).json["expense"]["id"]
    assert rahaf.delete(f"/api/expenses/{expense_id}", json={}).status_code == 200
    assert rahaf.delete(f"/api/expenses/{expense_id}", json={}).status_code == 404
    assert rahaf.delete("/api/expenses/not-an-id", json={}).status_code in (404, 405)


@pytest.mark.parametrize("amount", [4300.5, 4300.0, -1, 1_000_000_001, "4300", True, None])
def test_money_must_be_whole_agorot(rahaf, amount):
    assert rahaf.put("/api/income", json={"income": amount}).status_code == 400
    assert rahaf.post("/api/expenses", json={**RENT, "amount": amount}).status_code == 400
    assert rahaf.put("/api/goal", json={**GOAL, "target": amount}).status_code == 400


@pytest.mark.parametrize("path, body, field", [
    ("expenses", {**RENT, "kind": "other"}, "kind"), ("expenses", {**RENT, "name": " "}, "name"),
    ("expenses", {**RENT, "name": "x" * 61}, "name"), ("expenses", {**RENT, "name": "a\x00b"}, "name"),
    ("goal", {**GOAL, "target": 0}, "target"), ("goal", {**GOAL, "deadline": "20-06-2027"}, "deadline"),
    ("goal", {**GOAL, "deadline": None}, "deadline"),
])
def test_bad_budget_input_names_the_field(rahaf, path, body, field):
    r = rahaf.open(f"/api/{path}", method="POST" if path == "expenses" else "PUT", json=body)
    assert (r.status_code, r.json) == (400, {"error": "invalid_input", "field": field})


# ---------- one user can't reach another user's data ----------
def test_users_only_reach_their_own_data(rahaf, new_browser, sql):
    rahaf.put("/api/income", json={"income": 430000})
    rahaf.put("/api/goal", json=GOAL)
    rent_id = rahaf.post("/api/expenses", json=RENT).json["expense"]["id"]
    rahaf_id = str(sql("select id from users").fetchone()[0])

    dania = new_browser()
    dania.post("/api/signup", json=DANIA)
    assert dania.get("/api/income").json == {"income": 0}
    assert dania.get("/api/expenses").json == {"expenses": []}
    assert dania.get("/api/goal").json == {"goal": None}
    assert dania.delete(f"/api/expenses/{rent_id}", json={}).status_code == 404
    assert dania.put(f"/api/expenses/{rent_id}", json={**RENT, "amount": 1}).status_code == 404
    assert rahaf.get("/api/expenses").json["expenses"][0]["amount"] == RENT["amount"]
    # Naming another user in the request changes nothing.
    dania.put("/api/income", json={"income": 7, "user_id": rahaf_id})
    dania.put("/api/goal", json={**GOAL, "name": "hers", "user_id": rahaf_id})
    dania.post("/api/expenses", json={**RENT, "user_id": rahaf_id})

    assert rahaf.get("/api/income").json == {"income": 430000}
    assert rahaf.get("/api/goal").json == {"goal": GOAL}
    assert [e["id"] for e in rahaf.get("/api/expenses").json["expenses"]] == [rent_id]


@pytest.mark.parametrize("method, path", [
    ("GET", "income"), ("PUT", "income"), ("GET", "expenses"), ("POST", "expenses"),
    ("DELETE", "expenses/00000000-0000-0000-0000-000000000000"),
    ("PUT", "expenses/00000000-0000-0000-0000-000000000000"), ("GET", "goal"), ("PUT", "goal"),
    ("POST", "import"), ("GET", "contributions"), ("POST", "contributions"),
    ("DELETE", "contributions/00000000-0000-0000-0000-000000000000"),
    ("GET", "plan"), ("PUT", "plan"), ("DELETE", "plan"), ("GET", "rejections"), ("PUT", "rejections/alt_a"),
])
def test_guests_get_no_account_data(browser, method, path):
    r = browser.open(f"/api/{path}", method=method, json={})
    assert (r.status_code, r.json) == (401, {"error": "login_required"})


# ---------- delete account ----------
def test_delete_account_needs_the_password_and_removes_everything(rahaf, new_browser, sql):
    rahaf.put("/api/income", json={"income": 430000})
    rahaf.put("/api/goal", json=GOAL)
    rahaf.post("/api/expenses", json=RENT)
    assert rahaf.post("/api/contributions", json=SAVING).status_code == 201
    assert rahaf.put("/api/plan", json=PLAN).status_code == 200
    assert rahaf.put("/api/rejections/alt_a", json={"fingerprint": "0123456789abcdef"}).status_code == 200
    new_browser().post("/api/signup", json=DANIA)

    assert rahaf.delete("/api/me", json={"password": "wrong-password"}).json == {"error": "wrong_password"}
    assert rahaf.get("/api/me").json["user"]
    assert rahaf.delete("/api/me", json={"password": RAHAF["password"]}).status_code == 200
    assert rahaf.get("/api/me").json == {"user": None}
    assert [r[0] for r in sql("select username from users")] == [DANIA["username"]]
    for table in ("budgets", "expenses", "goals", "contributions", "plans", "rejections"):
        assert sql(f"select count(*) from {table}").fetchone()[0] == 0
    assert sql("select count(*) from sessions").fetchone()[0] == 1


# ---------- the site itself ----------
def test_the_server_also_serves_the_site(browser):
    assert "PocketWise" in browser.get("/").text
    assert browser.get("/auth/login.html").status_code == 200
    assert browser.get("/js/auth.js").mimetype == "text/javascript"
    for private in ("/../requirements.txt", "/%2e%2e/requirements.txt", "/.env", "/backend/app/__init__.py"):
        assert browser.get(private).status_code == 404
    assert browser.get("/api/nothing").json == {"error": "not_found"}
    assert browser.get("/api/me").headers["Cache-Control"] == "no-store"


def test_database_down_is_a_clear_error_without_details():
    app = create_app("postgresql://someone:hidden-pass@127.0.0.1:1/none")
    r = app.test_client().post("/api/login", json={"email": "a@example.com", "password": "whatever1"})
    assert (r.status_code, r.json) == (503, {"error": "unavailable"})


def test_no_database_password_in_the_project():
    """A real database address must live only in .env (ignored by git) and in the host's settings."""
    skip = {".git", ".venv", ".localdb", "node_modules", "__pycache__", ".pytest_cache"}
    for f in ROOT.rglob("*"):
        if f.is_file() and not skip & set(f.relative_to(ROOT).parts) and f.name != ".env" \
                and f.suffix in {".py", ".js", ".html", ".css", ".md", ".sql", ".json", ".yml", ".toml", ".txt", ".ini"}:
            text = f.read_text(encoding="utf-8", errors="ignore")
            assert not re.search(r"npg_[A-Za-z0-9]{8,}|postgres(ql)?://[^\s\"'`]+:[^\s\"'`]+@[^\s\"'`]+\.neon\.tech", text), f


def test_behind_the_host_the_attempt_limit_follows_the_visitors_real_address(db_url, sql):
    """Railway sends the visitor's address in X-Real-IP. X-Forwarded-For can be made up, so it must not reset the limit."""
    client = create_app(db_url, trust_proxy=True).test_client()

    def wrong_login(address, i=0):
        return client.post("/api/login", json={"email": RAHAF["email"], "password": "wrong-password"},
                           headers={"X-Real-IP": address, "X-Forwarded-For": f"10.0.0.{i}"}).status_code

    assert [wrong_login("203.0.113.5", i) for i in range(6)] == [401] * 5 + [429]
    assert wrong_login("203.0.113.6") == 401, "another visitor is not blocked"


def test_an_expense_can_be_edited_and_keeps_its_place(rahaf):
    first = rahaf.post("/api/expenses", json=RENT).json["expense"]
    second = rahaf.post("/api/expenses", json={**RENT, "name": "קפה"}).json["expense"]
    changed = {"name": "שכירות", "amount": 230050, "kind": "flexible", "category": "fun"}
    r = rahaf.put(f"/api/expenses/{first['id']}", json=changed)
    assert (r.status_code, r.json) == (200, {"expense": {"id": first["id"], **changed}})
    assert rahaf.get("/api/expenses").json["expenses"] == [{"id": first["id"], **changed}, second]
    for bad in ({"amount": -1}, {"amount": 1.5}, {"kind": "other"}, {"name": " "}):
        assert rahaf.put(f"/api/expenses/{first['id']}", json={**changed, **bad}).status_code == 400
    assert rahaf.get("/api/expenses").json["expenses"][0] == {"id": first["id"], **changed}


# ---------- change password ----------
NEW_PASSWORD = "another-horse-9"


def test_change_password_keeps_this_browser_and_logs_out_the_others(rahaf, new_browser):
    other, dania = new_browser(), new_browser()
    login(other, RAHAF)
    dania.post("/api/signup", json=DANIA)
    old_token = rahaf.get_cookie("pocketwise_session").value
    r = rahaf.post("/api/password", json={"password": RAHAF["password"], "newPassword": NEW_PASSWORD})
    assert (r.status_code, r.json["user"]["username"]) == (200, "rahaf_test")
    assert rahaf.get("/api/me").json["user"] and rahaf.get_cookie("pocketwise_session").value != old_token
    assert other.get("/api/me").json == {"user": None}
    assert dania.get("/api/me").json["user"], "other people stay logged in"
    assert login(new_browser(), RAHAF).status_code == 401
    assert login(new_browser(), RAHAF, password=NEW_PASSWORD).status_code == 200
    assert login(new_browser(), DANIA).status_code == 200


def test_change_password_needs_the_current_one_and_limits_guesses(rahaf, new_browser):
    body = {"password": "wrong-password", "newPassword": NEW_PASSWORD}
    replies = [rahaf.post("/api/password", json=body) for _ in range(6)]
    assert [r.status_code for r in replies] == [403] * 5 + [429]
    assert replies[0].json == {"error": "wrong_password"}
    assert new_browser().post("/api/password", json=body).status_code == 401


@pytest.mark.parametrize("new", ["short12", "x" * 73, None, 12345678])
def test_change_password_rejects_a_bad_new_password(rahaf, new_browser, new):
    r = rahaf.post("/api/password", json={"password": RAHAF["password"], "newPassword": new})
    assert (r.status_code, r.json) == (400, {"error": "invalid_input", "field": "newPassword"})
    assert login(new_browser(), RAHAF).status_code == 200


# ---------- copy a guest budget into an account ----------
BUDGET = {"income": 430000, "expenses": [{**RENT, "name": f"הוצאה {i}"} for i in range(12)], "goal": GOAL}


def saved(client):
    return {"income": client.get("/api/income").json["income"], "goal": client.get("/api/goal").json["goal"],
            "expenses": [{k: e[k] for k in RENT} for e in client.get("/api/expenses").json["expenses"]]}


def test_a_guest_budget_can_be_copied_into_an_empty_account(rahaf):
    assert rahaf.post("/api/import", json=BUDGET).status_code == 201
    assert saved(rahaf) == BUDGET, "same amounts, in the same order"


def test_copying_works_without_a_goal(rahaf):
    budget = {"income": 0, "expenses": [RENT], "goal": None}
    assert rahaf.post("/api/import", json=budget).status_code == 201
    assert saved(rahaf) == budget


@pytest.mark.parametrize("path, body", [("income", {"income": 1}), ("goal", GOAL), ("expenses", RENT)])
def test_copying_never_overwrites_an_account_with_data(rahaf, path, body):
    rahaf.open(f"/api/{path}", method="POST" if path == "expenses" else "PUT", json=body)
    before = saved(rahaf)
    r = rahaf.post("/api/import", json=BUDGET)
    assert (r.status_code, r.json) == (409, {"error": "account_not_empty"})
    assert saved(rahaf) == before


@pytest.mark.parametrize("change", [
    {"income": 1.5}, {"expenses": [RENT, {**RENT, "amount": -1}]}, {"expenses": "x"}, {"expenses": [5]},
    {"goal": {**GOAL, "deadline": "soon"}}, {"goal": 5},
])
def test_a_bad_budget_copies_nothing_at_all(rahaf, change):
    assert rahaf.post("/api/import", json={**BUDGET, **change}).status_code == 400
    assert saved(rahaf) == {"income": 0, "expenses": [], "goal": None}


def test_copying_brings_the_savings_history_too(rahaf):
    savings = [{**SAVING, "id": f"{i}1111111-1111-4111-8111-111111111111", "amount": 100 + i} for i in range(8, 0, -1)]
    assert rahaf.post("/api/import", json={**BUDGET, "contributions": savings}).status_code == 201
    assert rahaf.get("/api/contributions").json == {"contributions": savings}


def test_copying_savings_without_a_goal_copies_nothing(rahaf):
    r = rahaf.post("/api/import", json={**BUDGET, "goal": None, "contributions": [SAVING]})
    assert r.status_code == 400
    assert saved(rahaf)["expenses"] == []


# ---------- savings (D7) ----------
def test_savings_are_recorded_and_can_be_removed(rahaf):
    rahaf.put("/api/goal", json=GOAL)
    later = {"id": "22222222-2222-4222-8222-222222222222", "amount": 1, "date": "2026-12-28"}
    assert rahaf.post("/api/contributions", json=later).status_code == 201
    r = rahaf.post("/api/contributions", json=SAVING)
    assert (r.status_code, r.json) == (201, {"contribution": SAVING})
    assert rahaf.get("/api/contributions").json == {"contributions": [SAVING, later]}, "oldest date first"
    assert rahaf.delete(f"/api/contributions/{later['id']}", json={}).status_code == 200
    assert rahaf.delete(f"/api/contributions/{later['id']}", json={}).status_code == 404
    assert rahaf.get("/api/contributions").json == {"contributions": [SAVING]}


def test_a_double_click_is_recorded_once(rahaf):
    rahaf.put("/api/goal", json=GOAL)
    assert [rahaf.post("/api/contributions", json=SAVING).status_code for _ in range(2)] == [201, 200]
    assert rahaf.get("/api/contributions").json == {"contributions": [SAVING]}


def test_savings_need_a_goal_and_stay_when_it_changes(rahaf):
    r = rahaf.post("/api/contributions", json=SAVING)
    assert (r.status_code, r.json) == (409, {"error": "no_goal"})
    rahaf.put("/api/goal", json=GOAL)
    rahaf.post("/api/contributions", json=SAVING)
    rahaf.put("/api/goal", json={**GOAL, "target": 700000})
    assert rahaf.get("/api/contributions").json == {"contributions": [SAVING]}


@pytest.mark.parametrize("change, field", [
    ({"amount": 0}, "amount"), ({"amount": -5}, "amount"), ({"amount": 1.5}, "amount"), ({"amount": True}, "amount"),
    ({"amount": 1_000_000_001}, "amount"), ({"date": "27/12/2026"}, "date"), ({"date": None}, "date"),
    ({"id": "abc"}, "id"), ({"id": None}, "id"), ({"id": 5}, "id"),
])
def test_bad_savings_are_refused(rahaf, change, field):
    rahaf.put("/api/goal", json=GOAL)
    r = rahaf.post("/api/contributions", json={**SAVING, **change})
    assert (r.status_code, r.json) == (400, {"error": "invalid_input", "field": field})
    assert rahaf.get("/api/contributions").json == {"contributions": []}


def test_savings_of_other_users_are_out_of_reach(rahaf, new_browser):
    rahaf.put("/api/goal", json=GOAL)
    rahaf.post("/api/contributions", json=SAVING)
    dania = new_browser()
    dania.post("/api/signup", json=DANIA)
    dania.put("/api/goal", json=GOAL)
    assert dania.get("/api/contributions").json == {"contributions": []}
    assert dania.delete(f"/api/contributions/{SAVING['id']}", json={}).status_code == 404
    # The same id from another user is a separate saving, and says nothing about the first one.
    assert dania.post("/api/contributions", json={**SAVING, "amount": 7}).status_code == 201
    assert rahaf.get("/api/contributions").json == {"contributions": [SAVING]}


# ---------- the confirmed plan and rejected suggestions (D5, D6) ----------
CONFIRMED = {"plan": {"monthly": 75000, "start": "2026-12-27"}}
FUN = {"name": "קפה", "amount": 25000, "kind": "flexible"}


def test_confirming_a_plan_updates_the_goal_and_replaces_the_old_plan(rahaf):
    assert rahaf.get("/api/plan").json == {"plan": None}
    assert rahaf.put("/api/plan", json=PLAN).json == {"error": "no_goal"}
    rahaf.put("/api/goal", json=GOAL)
    r = rahaf.put("/api/plan", json=PLAN)
    assert (r.status_code, r.json) == (200, CONFIRMED)
    assert rahaf.get("/api/plan").json == CONFIRMED
    assert rahaf.get("/api/goal").json == {"goal": {**GOAL, "deadline": "2027-08-27"}}
    rahaf.put("/api/plan", json={**PLAN, "monthly": 5})
    assert rahaf.get("/api/plan").json["plan"]["monthly"] == 5


def test_other_changes_never_touch_the_plan(rahaf):
    rahaf.put("/api/goal", json=GOAL)
    rahaf.put("/api/plan", json=PLAN)
    rahaf.put("/api/income", json={"income": 1})
    rahaf.put("/api/goal", json={**GOAL, "target": 900000})
    rahaf.post("/api/contributions", json=SAVING)
    assert rahaf.get("/api/plan").json == CONFIRMED
    assert rahaf.delete("/api/plan", json={}).status_code == 200
    assert rahaf.get("/api/plan").json == {"plan": None}
    assert rahaf.get("/api/goal").json["goal"]["target"] == 900000


def test_a_plan_can_reduce_flexible_expenses(rahaf):
    rahaf.put("/api/goal", json=GOAL)
    rahaf.post("/api/expenses", json=RENT)
    fun = rahaf.post("/api/expenses", json=FUN).json["expense"]
    body = {**PLAN, "changes": [{"id": fun["id"], "from": 25000, "to": 10000}]}
    assert rahaf.put("/api/plan", json=body).status_code == 200
    assert [e["amount"] for e in rahaf.get("/api/expenses").json["expenses"]] == [RENT["amount"], 10000]
    # Sent again by mistake: refused, so the expense is never reduced twice.
    r = rahaf.put("/api/plan", json=body)
    assert (r.status_code, r.json) == (409, {"error": "expenses_changed"})
    assert rahaf.get("/api/expenses").json["expenses"][1]["amount"] == 10000


def test_a_plan_never_changes_an_essential_expense_or_someone_elses(rahaf, new_browser):
    rahaf.put("/api/goal", json=GOAL)
    rent = rahaf.post("/api/expenses", json=RENT).json["expense"]
    fun = rahaf.post("/api/expenses", json=FUN).json["expense"]
    ok = {"id": fun["id"], "from": 25000, "to": 0}
    r = rahaf.put("/api/plan", json={**PLAN, "changes": [ok, {"id": rent["id"], "from": RENT["amount"], "to": 1}]})
    assert r.status_code == 409
    dania = new_browser()
    dania.post("/api/signup", json=DANIA)
    dania.put("/api/goal", json=GOAL)
    assert dania.put("/api/plan", json={**PLAN, "changes": [ok]}).status_code == 409
    assert [e["amount"] for e in rahaf.get("/api/expenses").json["expenses"]] == [RENT["amount"], 25000], "all or nothing"
    assert rahaf.get("/api/goal").json == {"goal": GOAL}
    assert rahaf.get("/api/plan").json == dania.get("/api/plan").json == {"plan": None}


@pytest.mark.parametrize("change", [
    {"monthly": 0}, {"monthly": 1.5}, {"start": "today"}, {"target": 0}, {"deadline": None}, {"changes": 5}, {"changes": [5]},
    {"changes": [{"id": "x", "from": 5, "to": 1}]},
    {"changes": [{"id": "11111111-1111-4111-8111-111111111111", "from": 5, "to": 6}]},
])
def test_bad_plans_are_refused(rahaf, change):
    rahaf.put("/api/goal", json=GOAL)
    assert rahaf.put("/api/plan", json={**PLAN, **change}).status_code == 400
    assert rahaf.get("/api/plan").json == {"plan": None}


def test_rejected_suggestions_are_remembered_per_user(rahaf, new_browser):
    first, second = "0123456789abcdef", "fedcba9876543210"
    assert rahaf.put("/api/rejections/alt_a", json={"fingerprint": first}).json == {"error": "no_goal"}
    rahaf.put("/api/goal", json=GOAL)
    for kind, value in (("alt_a", first), ("alt_b", first), ("alt_a", second), ("alt_a", second)):
        assert rahaf.put(f"/api/rejections/{kind}", json={"fingerprint": value}).status_code == 200
    assert rahaf.get("/api/rejections").json == {"rejections": [{"type": "alt_a", "fingerprint": second},
                                                                {"type": "alt_b", "fingerprint": first}]}
    assert rahaf.put("/api/rejections/alt_z", json={"fingerprint": first}).status_code == 400
    for bad in ("ABC", "x" * 16, None, 5):
        assert rahaf.put("/api/rejections/alt_c", json={"fingerprint": bad}).status_code == 400
    dania = new_browser()
    dania.post("/api/signup", json=DANIA)
    assert dania.get("/api/rejections").json == {"rejections": []}


def test_copying_brings_the_plan_and_rejections_too(rahaf):
    extra = {**CONFIRMED, "rejections": [{"type": "alt_c", "fingerprint": "0123456789abcdef"}]}
    assert rahaf.post("/api/import", json={**BUDGET, "goal": None, **extra}).status_code == 400
    assert rahaf.post("/api/import", json={**BUDGET, **extra}).status_code == 201
    assert rahaf.get("/api/plan").json == CONFIRMED
    assert rahaf.get("/api/rejections").json == {"rejections": extra["rejections"]}
    assert rahaf.get("/api/goal").json == {"goal": GOAL}, "copying a plan doesn't change the goal"


def test_category_and_budget_are_saved_and_a_zero_removes_the_budget(rahaf):
    rahaf.post("/api/expenses", json={**RENT, "category": "food"})
    assert rahaf.get("/api/expenses").json["expenses"][0]["category"] == "food"
    assert rahaf.put("/api/category-budgets/food", json={"amount": 120000}).status_code == 200
    assert rahaf.get("/api/category-budgets").json == {"budgets": {"food": 120000}}
    assert rahaf.put("/api/category-budgets/food", json={"amount": 0}).status_code == 200
    assert rahaf.get("/api/category-budgets").json == {"budgets": {}}
    assert rahaf.put("/api/category-budgets/cars", json={"amount": 100}).status_code == 400
    assert rahaf.put("/api/category-budgets/cosmetics", json={"amount": 100}).status_code == 200
    assert rahaf.post("/api/expenses", json={**RENT, "category": "rent"}).status_code == 201


def test_a_gift_is_recorded_once_and_only_its_owner_sees_it(rahaf, new_browser):
    gift = {"id": "3f2b1c9e-8a4d-4b6e-9f10-2c5d7e8a9b01", "name": "ice cream", "amount": 2000, "date": "2026-12-28"}
    assert rahaf.post("/api/gifts", json=gift).status_code == 201
    assert rahaf.post("/api/gifts", json=gift).status_code == 201
    assert rahaf.get("/api/gifts").json == {"gifts": [{**gift, "category": "presents", "kind": "flexible"}]}
    assert rahaf.get("/api/expenses").json == {"expenses": []}
    assert rahaf.post("/api/gifts", json={**gift, "amount": 0}).status_code == 400
    assert rahaf.post("/api/gifts", json={**gift, "category": "cars"}).status_code == 400
    assert rahaf.delete(f"/api/gifts/{gift['id']}", json={}).status_code == 200
    assert rahaf.get("/api/gifts").json == {"gifts": []}


# ---------- migrations run by themselves before each release (Railway's pre-deploy command) ----------
def test_migrations_never_delete_data():
    """They run on the live database without anyone looking, and the old version still runs while they do."""
    for path in MIGRATIONS.glob("*.sql"):
        code = re.sub(r"--.*", "", path.read_text(encoding="utf-8")).replace("on delete cascade", "")
        # Replacing a constraint keeps every row: dropped and added again, under the same name, in one command.
        code = re.sub(r"\bdrop\s+constraint\s+(\w+)\s*,\s*(?=add\s+constraint\s+\1\b)", "", code, flags=re.I)
        assert not re.search(r"\b(drop|truncate|delete|rename)\b", code, re.I), f"{path.name}: ask the team, and run it by hand"


def test_a_failing_migration_changes_nothing(db_url, sql, tmp_path, monkeypatch):
    monkeypatch.setattr("app.migrate.MIGRATIONS", tmp_path)
    (tmp_path / "900_good.sql").write_text("create table half_done (id int);")
    (tmp_path / "901_bad.sql").write_text("create table oops (id no_such_type);")
    with pytest.raises(psycopg.Error):
        migrate(db_url)
    assert sql("select to_regclass('half_done') as t").fetchone() == (None,)
    assert sql("select count(*) from schema_migrations where name ~ '^90'").fetchone() == (0,)


def test_two_releases_at_once_run_a_migration_once(db_url, sql, tmp_path, monkeypatch):
    monkeypatch.setattr("app.migrate.MIGRATIONS", tmp_path)
    (tmp_path / "902_slow.sql").write_text("create table only_once (id int); select pg_sleep(0.5);")
    try:
        with ThreadPoolExecutor(2) as pool:
            assert sorted(pool.map(migrate, [db_url, db_url])) == [[], ["902_slow.sql"]]
    finally:
        sql("drop table if exists only_once")
        sql("delete from schema_migrations where name = '902_slow.sql'")


def test_own_categories_are_saved_changed_and_private(rahaf, new_browser):
    own = "c-3f2b1c9e-8a4d-4b6e-9f10-2c5d7e8a9b01"
    setting = {"name": "Coffee", "colour": "#112233", "icon": "restaurants", "hidden": False}
    assert rahaf.put(f"/api/categories/{own}", json=setting).status_code == 200
    assert rahaf.post("/api/expenses", json={**RENT, "category": own}).status_code == 201
    assert rahaf.put(f"/api/categories/{own}", json={**setting, "hidden": True}).status_code == 200
    assert rahaf.get("/api/categories").json == {"categories": [{"id": own, **setting, "hidden": True}]}
    assert rahaf.get("/api/expenses").json["expenses"][0]["category"] == own, "hiding keeps the expenses"
    assert rahaf.put("/api/categories/food", json={**setting, "name": None}).status_code == 200
    for bad in ({**setting, "colour": "red"}, {**setting, "icon": "x"}, {**setting, "name": None}, {**setting, "name": "a" * 31}):
        assert rahaf.put(f"/api/categories/{own}", json=bad).status_code == 400
    assert rahaf.put("/api/categories/other", json={**setting, "hidden": True}).status_code == 400
    assert rahaf.put("/api/categories/cars", json=setting).status_code == 400
    stranger = new_browser()
    assert stranger.get("/api/categories").status_code == 401

def test_each_month_keeps_its_own_income_and_expenses(rahaf, sql, new_browser):
    assert rahaf.get("/api/history").json == {"history": []}, "nothing entered, nothing recorded"
    assert rahaf.put("/api/income", json={"income": 400000}).status_code == 200
    added = rahaf.post("/api/expenses", json=RENT).json["expense"]
    now = rahaf.get("/api/history").json["history"]
    assert [(m["income"], [e["amount"] for e in m["expenses"]]) for m in now] == [(400000, [220000])]
    # Pretend that record is from an earlier month, then change everything.
    sql("update monthly_history set month = date '2020-01-01'")
    assert rahaf.put("/api/income", json={"income": 500000}).status_code == 200
    assert rahaf.delete(f"/api/expenses/{added['id']}", json={}).status_code == 200
    old, new = rahaf.get("/api/history").json["history"]
    assert (old["month"], old["income"], old["expenses"]) == ("2020-01", 400000, [{**RENT, "category": "other"}])
    assert (new["income"], new["expenses"]) == (500000, [])
    assert new_browser().get("/api/history").status_code == 401


def test_data_from_before_the_history_is_recorded_on_first_look(rahaf, sql):
    rahaf.put("/api/income", json={"income": 300000})
    sql("delete from monthly_history")
    assert [m["income"] for m in rahaf.get("/api/history").json["history"]] == [300000]


def test_a_guests_earlier_months_are_copied(rahaf):
    past = {"month": "2020-01", "income": 100000, "expenses": [{**RENT, "category": "rent"}]}
    future = {"month": "2999-01", "income": 1, "expenses": []}
    body = {"income": 200000, "expenses": [], "history": [past, future]}
    assert rahaf.post("/api/import", json=body).status_code == 201
    first, current = rahaf.get("/api/history").json["history"]
    assert first == past and current["income"] == 200000

def test_correcting_a_past_month_changes_only_that_month(rahaf, sql, new_browser):
    rahaf.put("/api/income", json={"income": 400000})
    rahaf.post("/api/expenses", json=RENT)
    sql("update monthly_history set month = date '2020-01-01'")
    gift = {"id": "22222222-2222-4222-8222-222222222222", "name": "Shoes", "amount": 100, "date": "2020-01-10"}
    other = {**gift, "id": "33333333-3333-4333-8333-333333333333", "date": "2020-02-10"}
    for g in (gift, other):
        assert rahaf.post("/api/gifts", json=g).status_code == 201
    fix = {"income": 350000, "expenses": [], "oneTime": [{**gift, "amount": 90, "category": "clothes", "kind": "flexible"}]}
    assert rahaf.put("/api/history/2020-01", json=fix).status_code == 200
    first, second, current = rahaf.get("/api/history").json["history"]
    assert (first["month"], first["income"], first["expenses"]) == ("2020-01", 350000, [])
    assert (second["month"], second["income"], len(second["expenses"])) == ("2020-02", 400000, 1), "the next month stays"
    assert current["income"] == 400000 and rahaf.get("/api/income").json == {"income": 400000}
    assert [g["amount"] for g in rahaf.get("/api/gifts").json["gifts"]] == [90, 100]
    # An expense from another month is not removed through this one.
    assert rahaf.put("/api/history/2020-01", json={**fix, "oneTime": [], "removed": [other["id"], gift["id"]]}).status_code == 200
    assert [g["id"] for g in rahaf.get("/api/gifts").json["gifts"]] == [other["id"]]
    for month in (current["month"], "2019-12", "2999-01", "nonsense"):
        assert rahaf.put(f"/api/history/{month}", json=fix).status_code == 400
    assert new_browser().put("/api/history/2020-01", json=fix).status_code == 401

def test_several_goals_beside_the_first_one(rahaf, new_browser):
    assert rahaf.put("/api/goal", json=GOAL).status_code == 200
    assert rahaf.post("/api/contributions", json=SAVING).status_code == 201
    one = "44444444-4444-4444-8444-444444444444"
    trip = {"name": "Trip", "target": 300000, "initialSaved": 0, "deadline": "2027-08-01", "colour": "#112233",
            "icon": "travel", "priority": 1, "archived": False}
    assert rahaf.put(f"/api/goals/{one}", json=trip).status_code == 200
    saving = {**SAVING, "id": "55555555-5555-4555-8555-555555555555"}
    for _ in range(2):
        assert rahaf.post(f"/api/goals/{one}/savings", json=saving).status_code == 201
    listed = rahaf.get("/api/goals").json
    assert listed["main"] == {"colour": "#4F46E5", "icon": "other", "priority": 0}
    assert [(g["name"], len(g["contributions"])) for g in listed["goals"]] == [("Trip", 1)]
    assert len(rahaf.get("/api/contributions").json["contributions"]) == 1, "the first goal keeps only its own savings"
    assert rahaf.put("/api/goal-order", json={"order": [one, "main"]}).status_code == 200
    assert rahaf.put("/api/goal-style", json={"colour": "#000000", "icon": "tuition"}).status_code == 200
    assert rahaf.put("/api/goal", json=GOAL).status_code == 200
    assert rahaf.get("/api/goals").json["main"] == {"colour": "#000000", "icon": "tuition", "priority": 1}, "saving the goal keeps its style"
    for bad in ({**trip, "colour": "red"}, {**trip, "icon": "x"}, {**trip, "target": 0}, {**trip, "archived": "yes"}):
        assert rahaf.put(f"/api/goals/{one}", json=bad).status_code == 400
    stranger = new_browser()
    assert stranger.get("/api/goals").status_code == 401
    assert stranger.post("/api/signup", json=DANIA).status_code == 201
    assert stranger.get("/api/goals").json == {"main": None, "goals": []}
    assert stranger.post(f"/api/goals/{one}/savings", json=saving).status_code == 404
    assert stranger.delete(f"/api/goals/{one}/savings/{saving['id']}", json={}).status_code == 404

    moved = "66666666-6666-4666-8666-666666666666"
    assert rahaf.post("/api/goal-archive", json={"id": moved}).status_code == 200
    assert rahaf.get("/api/goal").json == {"goal": None}
    old = next(g for g in rahaf.get("/api/goals").json["goals"] if g["id"] == moved)
    assert (old["name"], old["target"], old["initialSaved"], old["archived"]) == (GOAL["name"], 600000, 5000, True)
    assert [c["amount"] for c in old["contributions"]] == [SAVING["amount"]], "the savings move with the goal"
    assert rahaf.delete(f"/api/goals/{one}/savings/{saving['id']}", json={}).status_code == 200


def test_a_guests_goals_are_copied(rahaf):
    extra = {"id": "77777777-7777-4777-8777-777777777777", "name": "Trip", "target": 1000, "initialSaved": 0,
             "deadline": "2027-08-01", "colour": "#112233", "icon": "travel", "priority": 1, "archived": False,
             "contributions": [SAVING]}
    body = {"income": 100, "expenses": [], "goal": GOAL, "extraGoals": [extra], "goalStyle": {"colour": "#000000", "icon": "fun", "priority": 0}}
    assert rahaf.post("/api/import", json=body).status_code == 201
    listed = rahaf.get("/api/goals").json
    assert listed["main"]["icon"] == "fun" and listed["goals"] == [extra]

def test_the_wishlist_changes_no_money(rahaf, new_browser):
    one = "88888888-8888-4888-8888-888888888888"
    wish = {"name": "Headphones", "price": 40000, "category": "electronics", "priority": 1, "notify": True,
            "image": "data:image/jpeg;base64,AAAA"}
    assert rahaf.put(f"/api/wishlist/{one}", json=wish).status_code == 200
    assert rahaf.put(f"/api/wishlist/{one}", json={**wish, "price": 35000}).status_code == 200
    assert rahaf.get("/api/wishlist").json["wishlist"] == [{**wish, "id": one, "price": 35000}]
    assert rahaf.get("/api/gifts").json["gifts"] == [] and rahaf.get("/api/expenses").json["expenses"] == []
    for bad in ({**wish, "price": 0}, {**wish, "priority": 4}, {**wish, "image": "https://example.com/a.jpg"},
                {**wish, "image": "data:image/jpeg;base64," + "A" * 24000}, {**wish, "category": "x"}):
        assert rahaf.put(f"/api/wishlist/{one}", json=bad).status_code == 400
    stranger = new_browser()
    assert stranger.get("/api/wishlist").status_code == 401
    assert stranger.post("/api/signup", json=DANIA).status_code == 201
    assert stranger.get("/api/wishlist").json == {"wishlist": []}
    assert stranger.delete(f"/api/wishlist/{one}", json={}).status_code == 404
    assert rahaf.delete(f"/api/wishlist/{one}", json={}).status_code == 200


def test_a_guests_wishlist_is_copied(rahaf):
    wish = {"id": "99999999-9999-4999-8999-999999999999", "name": "Bag", "price": 100, "category": "clothes",
            "priority": 2, "notify": False, "image": None}
    assert rahaf.post("/api/import", json={"income": 100, "expenses": [], "goal": None, "wishlist": [wish]}).status_code == 201
    assert rahaf.get("/api/wishlist").json["wishlist"] == [wish]


def test_a_challenge_keeps_its_completion_and_belongs_to_its_owner(rahaf, new_browser):
    url = "/api/challenges/3f2b1c9e-8a4d-4b6e-9f10-2c5d7e8a9b13"
    body = {"type": "save", "period": "week", "name": None, "target": 5000, "start": "2026-12-30",
            "completedOn": None, "checkins": []}
    assert rahaf.put(url, json=body).status_code == 200
    assert rahaf.put(url, json={**body, "completedOn": "2027-01-02", "checkins": ["2026-12-31"]}).status_code == 200
    assert rahaf.put(url, json=body).status_code == 200
    [saved] = rahaf.get("/api/challenges").json["challenges"]
    assert saved["completedOn"] == "2027-01-02" and saved["target"] == 5000
    assert rahaf.put(url, json={**body, "target": 0}).status_code == 400
    assert rahaf.delete(url, json={}).status_code == 200
    assert rahaf.get("/api/challenges").json == {"challenges": []}


# ---------- forgot my password (D27): no email is really sent, the test collects it ----------
@pytest.fixture
def mailbox(app):
    sent = []
    app.config.update(SEND_MAIL=lambda to, subject, text: sent.append((to, text)), PUBLIC_URL="https://site.test",
                      RUN_LATER=lambda a, *args: reset._send_link(a, *args))
    return sent


def _token(mail):
    return re.search(r"reset-password\.html#token=(\S+)", mail[1]).group(1)


def test_reset_is_off_until_email_is_set_up(browser):
    assert browser.get("/api/password-reset").json == {"available": False}
    assert browser.post("/api/password-reset", json={"email": RAHAF["email"]}).status_code == 503


def test_a_reset_link_works_once_and_logs_everyone_out(rahaf, new_browser, mailbox, sql):
    other = new_browser()
    assert other.post("/api/password-reset", json={"email": RAHAF["email"].upper(), "lang": "en"}).json == {"ok": True}
    token = _token(mailbox[0])
    assert sql("select count(*) from password_resets where token_hash = %s", token).fetchone() == (0,)  # only its hash
    body = {"token": token, "newPassword": "a-brand-new-one"}
    assert other.post("/api/password-reset/confirm", json={**body, "newPassword": "short"}).status_code == 400
    assert other.post("/api/password-reset/confirm", json=body).json == {"ok": True}
    assert other.post("/api/password-reset/confirm", json=body).json == {"error": "reset_invalid"}
    assert rahaf.get("/api/me").json == {"user": None}
    assert other.post("/api/login", json={"email": RAHAF["email"], "password": "a-brand-new-one"}).status_code == 200


def test_unknown_emails_get_the_same_answer_and_no_mail(browser, mailbox):
    assert browser.post("/api/password-reset", json={"email": "nobody@example.com"}).json == {"ok": True}
    assert mailbox == []


def test_an_old_or_expired_link_fails(rahaf, mailbox, sql):
    rahaf.post("/api/password-reset", json={"email": RAHAF["email"]})
    rahaf.post("/api/password-reset", json={"email": RAHAF["email"]})
    first, second = (_token(m) for m in mailbox)
    body = {"newPassword": "a-brand-new-one"}
    assert rahaf.post("/api/password-reset/confirm", json={**body, "token": first}).status_code == 400
    sql("update password_resets set expires_at = now() - interval '1 second'")
    assert rahaf.post("/api/password-reset/confirm", json={**body, "token": second}).status_code == 400


def test_asking_too_often_is_limited(browser, mailbox):
    for _ in range(3):
        assert browser.post("/api/password-reset", json={"email": "nobody@example.com"}).status_code == 200
    assert browser.post("/api/password-reset", json={"email": "nobody@example.com"}).status_code == 429


# ---------- sources of income (D28) ----------
SALARY = "10000000-0000-4000-8000-000000000001"
PRESENT = "10000000-0000-4000-8000-000000000002"


def test_an_existing_income_becomes_one_source(rahaf):
    rahaf.put("/api/income", json={"income": 400000})
    [source] = rahaf.get("/api/incomes").json["incomes"]
    assert (source["amount"], source["kind"], source["name"]) == (400000, "fixed", None)


def test_the_monthly_income_is_the_sum_of_the_fixed_sources(rahaf, new_browser):
    salary = {"name": "Work", "category": "salary", "amount": 300000, "kind": "fixed"}
    once = {"name": "Gift", "category": "family", "amount": 50000, "kind": "once", "date": "2026-01-15"}
    assert rahaf.put(f"/api/incomes/{SALARY}", json=salary).status_code == 200
    assert rahaf.put(f"/api/incomes/{PRESENT}", json=once).status_code == 200
    assert rahaf.get("/api/income").json == {"income": 300000}
    rahaf.put(f"/api/incomes/{SALARY}", json={**salary, "amount": 350000})
    assert rahaf.get("/api/income").json == {"income": 350000}
    assert len(rahaf.get("/api/incomes").json["incomes"]) == 2
    assert rahaf.put(f"/api/incomes/{SALARY}", json={**salary, "category": "lottery"}).status_code == 400
    assert rahaf.delete(f"/api/incomes/{SALARY}", json={}).status_code == 200
    assert rahaf.get("/api/income").json == {"income": 0}
    assert new_browser().get("/api/incomes").status_code == 401


# ---------- the payment day of a bill (D30) ----------
def test_a_payment_day_is_kept_and_checked(rahaf):
    bill = {"name": "net", "amount": 9900, "kind": "essential", "category": "utilities", "dueDay": 10}
    created = rahaf.post("/api/expenses", json=bill).json["expense"]
    assert created["dueDay"] == 10
    assert rahaf.get("/api/expenses").json["expenses"][0]["dueDay"] == 10
    without = {k: v for k, v in bill.items() if k != "dueDay"}
    assert "dueDay" not in rahaf.put(f"/api/expenses/{created['id']}", json=without).json["expense"]
    assert rahaf.post("/api/expenses", json={**bill, "dueDay": 32}).status_code == 400


def test_a_guest_budget_brings_its_payment_days(rahaf):
    expense = {"name": "net", "amount": 9900, "kind": "essential", "category": "utilities", "dueDay": 3}
    body = {"income": 0, "expenses": [expense], "goal": None, "contributions": [], "plan": None, "rejections": []}
    assert rahaf.post("/api/import", json=body).status_code == 201
    assert rahaf.get("/api/expenses").json["expenses"][0]["dueDay"] == 3
