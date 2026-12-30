"""The logged-in user's income, expenses and goal. Every query is limited to the user from the session;
an id sent by the browser is never trusted on its own. All amounts are integer agorot."""
import re
from datetime import date
from uuid import UUID

from flask import Blueprint, jsonify
from psycopg.types.json import Jsonb

from pocketwise_engine.validation import KINDS, MAX_AMOUNT_AGOROT, ValidationError, parse_date, parse_name

from . import ApiError, connect, json_body
from .accounts import require_user

bp = Blueprint("budget", __name__, url_prefix="/api")
SUGGESTIONS = ("alt_a", "alt_b", "alt_c")
CATEGORIES = ("food", "restaurants", "rent", "utilities", "home", "transport", "tuition", "supplies", "health", "sport",
              "clothes", "jewelry", "cosmetics", "perfume", "care", "salon", "fun", "events", "travel", "subscriptions",
              "electronics", "presents", "donations", "pets", "unexpected", "other")


def _agorot(body: dict, field: str, minimum: int = 0) -> int:
    value = body.get(field)
    if type(value) is not int or not minimum <= value <= MAX_AMOUNT_AGOROT:  # `type`, because True is also an int
        raise ValidationError(field, "whole agorot are required")
    return value


def _name(body: dict) -> str:
    name = parse_name(body.get("name"), "name")
    if "\x00" in name:  # Postgres can't store it
        raise ValidationError("name", "invalid character")
    return name


CUSTOM_CATEGORY = re.compile(r"c-[0-9a-f-]{36}")  # the id the browser makes for a user's own category
MAX_CUSTOM_CATEGORIES = 50


def _category(value) -> str:
    if value not in CATEGORIES and not (isinstance(value, str) and CUSTOM_CATEGORY.fullmatch(value)):
        raise ValidationError("category", ", ".join(CATEGORIES))
    return value


def _category_setting(body: dict) -> tuple[str, str | None, str, str, bool]:
    """A user's own category, or their change to a built-in one (D19)."""
    category, name, hidden = _category(body.get("id")), body.get("name"), body.get("hidden", False)
    colour, icon = body.get("colour"), body.get("icon")
    if name is not None:
        name = _name(body)
    if (name is None and category not in CATEGORIES) or (name is not None and len(name) > 30):
        raise ValidationError("name", "1 to 30 characters")
    if not isinstance(colour, str) or not re.fullmatch(r"#[0-9A-Fa-f]{6}", colour):
        raise ValidationError("colour", "#rrggbb")
    if icon not in CATEGORIES:
        raise ValidationError("icon", "the icon of a built-in category")
    if type(hidden) is not bool or (hidden and category == "other"):
        raise ValidationError("hidden", "true or false, and never for other")
    return category, name, colour, icon, hidden


def _save_category_setting(conn, user: dict, setting: tuple) -> None:
    conn.execute("insert into category_settings (user_id, id, name, colour, icon, hidden) values (%s, %s, %s, %s, %s, %s)"
                 " on conflict (user_id, id) do update set name = excluded.name, colour = excluded.colour,"
                 " icon = excluded.icon, hidden = excluded.hidden", (user["id"], *setting))


@bp.get("/categories")
def list_categories():
    with connect() as conn:
        rows = conn.execute("select id, name, colour, icon, hidden from category_settings where user_id = %s order by id",
                            (require_user(conn)["id"],)).fetchall()
    return jsonify(categories=[dict(row) for row in rows])


@bp.put("/categories/<category>")
def save_category(category: str):
    with connect() as conn:
        user = require_user(conn)
        setting = _category_setting({**json_body(), "id": category})
        others = conn.execute("select count(*) as n from category_settings where user_id = %s and id like 'c-%%' and id <> %s",
                              (user["id"], category)).fetchone()["n"]
        if category not in CATEGORIES and others >= MAX_CUSTOM_CATEGORIES:
            raise ValidationError("id", "too many categories")
        _save_category_setting(conn, user, setting)
    return jsonify(ok=True)


def _expense(body: dict) -> tuple[str, int, str, str]:
    name, amount, kind = _name(body), _agorot(body, "amount"), body.get("kind")
    if kind not in KINDS:
        raise ValidationError("kind", "essential or flexible")
    return name, amount, kind, _category(body.get("category", "other")), _due_day(body)


def _due_day(body: dict) -> int | None:
    """The day of the month a bill is paid (D30). Optional."""
    day = body.get("dueDay")
    if day is not None and (type(day) is not int or not 1 <= day <= 31):
        raise ValidationError("dueDay", "a day of the month, 1 to 31")
    return day


def _public_expense(row: dict) -> dict:
    """Without a payment day the field is left out."""
    return {key: value for key, value in row.items() if key != "dueDay" or value is not None}


def _goal(body: dict) -> dict:
    return {"name": _name(body), "target": _agorot(body, "target", minimum=1),
            "initialSaved": _agorot({"initialSaved": 0, **body}, "initialSaved"),
            "deadline": parse_date(body.get("deadline"), "deadline")}


def _uuid(body: dict) -> UUID:
    try:
        return UUID(body.get("id"))
    except (ValueError, TypeError, AttributeError):
        raise ValidationError("id", "a UUID is required") from None


def _list(body: dict, field: str) -> list[dict]:
    items = body.get(field, [])
    if not isinstance(items, list) or not all(isinstance(item, dict) for item in items):
        raise ValidationError(field, "a list is required")
    return items


def _plan(body: dict) -> tuple[int, date]:
    return _agorot(body, "monthly", minimum=1), parse_date(body.get("start"), "start")


def _change(body: dict) -> tuple[UUID, int, int]:
    before, after = _agorot(body, "from"), _agorot(body, "to")
    if after > before:
        raise ValidationError("to", "a plan can only reduce an expense")
    return _uuid(body), before, after


def _rejection(kind, value) -> tuple[str, str]:
    if kind not in SUGGESTIONS:
        raise ValidationError("type", "alt_a, alt_b or alt_c")
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-f]{16}", value):
        raise ValidationError("fingerprint", "16 hex digits are required")
    return kind, value


def _contribution(body: dict) -> tuple[UUID, int, date]:
    return _uuid(body), _agorot(body, "amount", minimum=1), parse_date(body.get("date"), "date")


def _public_contribution(row: dict) -> dict:
    return {"id": row["id"], "amount": row["amount_agorot"], "date": row["saved_on"].isoformat()}


def _save_income(conn, user: dict, income: int) -> None:
    conn.execute("insert into budgets (user_id, monthly_income_agorot) values (%s, %s)"
                 " on conflict (user_id) do update set monthly_income_agorot = excluded.monthly_income_agorot",
                 (user["id"], income))


INCOME_CATEGORIES = ("salary", "scholarship", "family", "other")
MAX_INCOMES = 100


def _income(body: dict) -> tuple:
    """One source of income (D28), in the order of the columns of income_sources. The name may be null."""
    name, category, kind = body.get("name"), body.get("category"), body.get("kind")
    if name not in (None, ""):
        name = _name(body)
    if category not in INCOME_CATEGORIES:
        raise ValidationError("category", ", ".join(INCOME_CATEGORIES))
    if kind not in ("fixed", "once"):
        raise ValidationError("kind", "fixed or once")
    received = parse_date(body.get("date"), "date") if kind == "once" else None
    return _uuid(body), name or None, category, _agorot(body, "amount", minimum=1), kind, received


def _save_income_source(conn, user: dict, income: tuple) -> None:
    conn.execute("insert into income_sources (user_id, id, name, category, amount_agorot, kind, received_on)"
                 " values (%s, %s, %s, %s, %s, %s, %s) on conflict (user_id, id) do update set name = excluded.name,"
                 " category = excluded.category, amount_agorot = excluded.amount_agorot, kind = excluded.kind,"
                 " received_on = excluded.received_on", (user["id"], *income))


def _ensure_incomes(conn, user: dict) -> None:
    """A total saved before there were sources becomes one fixed source, so nothing is lost."""
    conn.execute("select 1 from users where id = %s for update", (user["id"],))  # two requests at once wait in line
    conn.execute("insert into income_sources (user_id, id, category, amount_agorot, kind)"
                 " select user_id, gen_random_uuid(), 'other', monthly_income_agorot, 'fixed' from budgets"
                 " where user_id = %(id)s and monthly_income_agorot > 0"
                 " and not exists (select 1 from income_sources where user_id = %(id)s)", {"id": user["id"]})


def _sync_income(conn, user: dict) -> None:
    """The monthly income used everywhere is the sum of the fixed sources."""
    total = conn.execute("select coalesce(sum(amount_agorot), 0)::bigint as n from income_sources"
                         " where user_id = %s and kind = 'fixed'", (user["id"],)).fetchone()["n"]
    if total > MAX_AMOUNT_AGOROT:
        raise ValidationError("amount", "the total income is too high")
    _save_income(conn, user, total)
    _record_month(conn, user)


def _save_plan(conn, user: dict, plan: tuple[int, date]) -> None:
    conn.execute("insert into plans (user_id, monthly_agorot, start_on) values (%s, %s, %s) on conflict (user_id)"
                 " do update set monthly_agorot = excluded.monthly_agorot, start_on = excluded.start_on",
                 (user["id"], *plan))


def _save_rejection(conn, user: dict, rejection: tuple[str, str]) -> None:
    conn.execute("insert into rejections (user_id, kind, fingerprint) values (%s, %s, %s)"
                 " on conflict (user_id, kind) do update set fingerprint = excluded.fingerprint", (user["id"], *rejection))


def _need_goal(conn, user: dict) -> None:
    if not conn.execute("select 1 from goals where user_id = %s", (user["id"],)).fetchone():
        raise ApiError(409, "no_goal")


def _save_goal(conn, user: dict, goal: dict) -> None:
    conn.execute("insert into goals (user_id, name, target_agorot, initial_saved_agorot, deadline)"
                 " values (%s, %s, %s, %s, %s) on conflict (user_id) do update set name = excluded.name,"
                 " target_agorot = excluded.target_agorot, initial_saved_agorot = excluded.initial_saved_agorot,"
                 " deadline = excluded.deadline", (user["id"], *goal.values()))


# The month as it is in Israel, where the users are; the server's own clock is UTC.
THIS_MONTH = "date_trunc('month', now() at time zone 'Asia/Jerusalem')::date"


def _record_month(conn, user: dict) -> None:
    """Keep this month's income and monthly expenses as they are now (D22). Earlier months are never touched.
    Someone who has not entered anything yet gets no record."""
    conn.execute(
        "insert into monthly_history (user_id, month, income_agorot, expenses)"
        f" select %(id)s, {THIS_MONTH},"
        " coalesce((select monthly_income_agorot from budgets where user_id = %(id)s), 0),"
        " coalesce((select jsonb_agg(jsonb_build_object('name', name, 'amount', amount_agorot, 'kind', kind,"
        " 'category', category) order by created_at, id) from expenses where user_id = %(id)s), '[]')"
        " where exists (select 1 from expenses where user_id = %(id)s)"
        " or exists (select 1 from budgets where user_id = %(id)s and monthly_income_agorot > 0)"
        " or exists (select 1 from monthly_history where user_id = %(id)s)"
        " on conflict (user_id, month) do update set income_agorot = excluded.income_agorot, expenses = excluded.expenses",
        {"id": user["id"]})


def _past_month(body: dict) -> tuple[date, int, list[dict]]:
    """A month of a guest's history, to be copied into the account."""
    month = body.get("month")
    if not isinstance(month, str) or not re.fullmatch(r"\d{4}-\d{2}", month):
        raise ValidationError("month", "YYYY-MM")
    expenses = [dict(zip(("name", "amount", "kind", "category"), _expense(e))) for e in _list(body, "expenses")]
    return parse_date(f"{month}-01", "month"), _agorot(body, "income"), expenses


MAX_EXTRA_GOALS = 30


def _style(body: dict) -> tuple[str, str]:
    colour, icon = body.get("colour"), body.get("icon")
    if not isinstance(colour, str) or not re.fullmatch(r"#[0-9A-Fa-f]{6}", colour):
        raise ValidationError("colour", "#rrggbb")
    if icon not in CATEGORIES:
        raise ValidationError("icon", "the icon of a built-in category")
    return colour, icon


def _extra_goal(body: dict) -> tuple:
    """One of the user's other goals (D23), in the order of the columns of extra_goals."""
    goal, priority, archived = _goal(body), body.get("priority", 0), body.get("archived", False)
    if type(priority) is not int or not 0 <= priority <= 1000:
        raise ValidationError("priority", "a small whole number")
    if type(archived) is not bool:
        raise ValidationError("archived", "true or false")
    return (_uuid(body), *goal.values(), *_style(body), priority, archived)


def _save_extra_goal(conn, user: dict, goal: tuple) -> None:
    conn.execute("insert into extra_goals (user_id, id, name, target_agorot, initial_saved_agorot, deadline, colour, icon,"
                 " priority, archived) values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s) on conflict (user_id, id) do update set"
                 " name = excluded.name, target_agorot = excluded.target_agorot, initial_saved_agorot ="
                 " excluded.initial_saved_agorot, deadline = excluded.deadline, colour = excluded.colour, icon = excluded.icon,"
                 " priority = excluded.priority, archived = excluded.archived", (user["id"], *goal))


def _save_extra_saving(conn, user: dict, goal_id: UUID, saving: tuple) -> None:
    """The same id twice is one saving."""
    conn.execute("insert into extra_contributions (user_id, goal_id, id, amount_agorot, saved_on) values (%s, %s, %s, %s, %s)"
                 " on conflict (user_id, id) do nothing", (user["id"], goal_id, *saving))


MAX_WISHES = 50
PICTURE = re.compile(r"data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+")


def _wish(body: dict) -> tuple:
    """A wish (D24), in the order of the columns of wishlist."""
    priority, notify, image = body.get("priority", 2), body.get("notify", True), body.get("image")
    if type(priority) is not int or priority not in (1, 2, 3):
        raise ValidationError("priority", "1, 2 or 3")
    if type(notify) is not bool:
        raise ValidationError("notify", "true or false")
    if image is not None and not (isinstance(image, str) and len(image) <= 24000 and PICTURE.fullmatch(image)):
        raise ValidationError("image", "a small picture")
    return (_uuid(body), _name(body), _agorot(body, "price", minimum=1), _category(body.get("category", "other")),
            priority, notify, image)


def _save_wish(conn, user: dict, wish: tuple) -> None:
    conn.execute("insert into wishlist (user_id, id, name, price_agorot, category, priority, notify, image)"
                 " values (%s, %s, %s, %s, %s, %s, %s, %s) on conflict (user_id, id) do update set name = excluded.name,"
                 " price_agorot = excluded.price_agorot, category = excluded.category, priority = excluded.priority,"
                 " notify = excluded.notify, image = excluded.image", (user["id"], *wish))


MAX_CHALLENGES = 200
CHALLENGE_TYPES = ("save", "flex", "count", "streak", "check")


def _challenge(body: dict) -> tuple:
    kind, period, name, checkins = body.get("type"), body.get("period"), body.get("name"), body.get("checkins", [])
    if kind not in CHALLENGE_TYPES or period not in ("week", "month"):
        raise ValidationError("type", "a known kind and period")
    if name is not None:
        name = _name(body)
    if not isinstance(checkins, list) or len(checkins) > 31:
        raise ValidationError("checkins", "a short list of dates")
    completed = body.get("completedOn")
    return (_uuid(body), kind, period, name, _agorot(body, "target", minimum=1), parse_date(body.get("start"), "start"),
            None if completed is None else parse_date(completed, "completedOn"),
            sorted({parse_date(day, "checkins") for day in checkins}))


def _save_challenge(conn, user: dict, challenge: tuple) -> None:
    """A new challenge, or progress on one: only the check-ins and the completion day change afterwards."""
    conn.execute("insert into challenges (user_id, id, type, period, name, target, start_on, completed_on, checkins)"
                 " values (%s, %s, %s, %s, %s, %s, %s, %s, %s) on conflict (user_id, id) do update set"
                 " checkins = excluded.checkins, completed_on = coalesce(challenges.completed_on, excluded.completed_on)",
                 (user["id"], *challenge))


@bp.get("/challenges")
def list_challenges():
    with connect() as conn:
        rows = conn.execute("select id, type, period, name, target, start_on, completed_on, checkins from challenges"
                            " where user_id = %s order by created_at, id", (require_user(conn)["id"],)).fetchall()
    return jsonify(challenges=[
        {"id": r["id"], "type": r["type"], "period": r["period"], "name": r["name"], "target": r["target"],
         "start": r["start_on"].isoformat(), "completedOn": r["completed_on"] and r["completed_on"].isoformat(),
         "checkins": [day.isoformat() for day in r["checkins"]]} for r in rows])


@bp.put("/challenges/<uuid:challenge_id>")
def save_challenge(challenge_id: UUID):
    with connect() as conn:
        user = require_user(conn)
        challenge = _challenge({**json_body(), "id": str(challenge_id)})
        count = conn.execute("select count(*) as n from challenges where user_id = %s and id <> %s",
                             (user["id"], challenge_id)).fetchone()["n"]
        if count >= MAX_CHALLENGES:
            raise ValidationError("challenges", "too many")
        _save_challenge(conn, user, challenge)
    return jsonify(ok=True)


@bp.delete("/challenges/<uuid:challenge_id>")
def remove_challenge(challenge_id: UUID):
    with connect() as conn:
        removed = conn.execute("delete from challenges where id = %s and user_id = %s",
                               (challenge_id, require_user(conn)["id"])).rowcount
    if not removed:
        raise ApiError(404, "not_found")
    return jsonify(ok=True)


@bp.get("/wishlist")
def list_wishes():
    with connect() as conn:
        rows = conn.execute("select id, name, price_agorot, category, priority, notify, image from wishlist"
                            " where user_id = %s order by priority, name, id", (require_user(conn)["id"],)).fetchall()
    return jsonify(wishlist=[{"id": r["id"], "name": r["name"], "price": r["price_agorot"], "category": r["category"],
                              "priority": r["priority"], "notify": r["notify"], "image": r["image"]} for r in rows])


@bp.put("/wishlist/<uuid:wish_id>")
def save_wish(wish_id: UUID):
    with connect() as conn:
        user = require_user(conn)
        wish = _wish({**json_body(), "id": str(wish_id)})
        others = conn.execute("select count(*) as n from wishlist where user_id = %s and id <> %s",
                              (user["id"], wish_id)).fetchone()["n"]
        if others >= MAX_WISHES:
            raise ValidationError("id", "too many wishes")
        _save_wish(conn, user, wish)
    return jsonify(ok=True)


@bp.delete("/wishlist/<uuid:wish_id>")
def remove_wish(wish_id: UUID):
    with connect() as conn:
        removed = conn.execute("delete from wishlist where user_id = %s and id = %s",
                               (require_user(conn)["id"], wish_id)).rowcount
    if not removed:
        raise ApiError(404, "not_found")
    return jsonify(ok=True)


@bp.get("/goals")
def list_goals():
    with connect() as conn:
        user = require_user(conn)
        main = conn.execute("select colour, icon, priority from goals where user_id = %s", (user["id"],)).fetchone()
        goals = conn.execute("select id, name, target_agorot, initial_saved_agorot, deadline, colour, icon, priority, archived"
                             " from extra_goals where user_id = %s order by priority, id", (user["id"],)).fetchall()
        savings = conn.execute("select goal_id, id, amount_agorot, saved_on from extra_contributions where user_id = %s"
                               " order by saved_on, created_at, id", (user["id"],)).fetchall()
    return jsonify(main=main and dict(main), goals=[
        {"id": g["id"], "name": g["name"], "target": g["target_agorot"], "initialSaved": g["initial_saved_agorot"],
         "deadline": g["deadline"].isoformat(), "colour": g["colour"], "icon": g["icon"], "priority": g["priority"],
         "archived": g["archived"], "contributions": [_public_contribution(s) for s in savings if s["goal_id"] == g["id"]]}
        for g in goals])


@bp.put("/goals/<uuid:goal_id>")
def save_extra_goal(goal_id: UUID):
    with connect() as conn:
        user = require_user(conn)
        goal = _extra_goal({**json_body(), "id": str(goal_id)})
        others = conn.execute("select count(*) as n from extra_goals where user_id = %s and id <> %s",
                              (user["id"], goal_id)).fetchone()["n"]
        if others >= MAX_EXTRA_GOALS:
            raise ValidationError("id", "too many goals")
        _save_extra_goal(conn, user, goal)
    return jsonify(ok=True)


@bp.post("/goals/<uuid:goal_id>/savings")
def add_extra_saving(goal_id: UUID):
    with connect() as conn:
        user = require_user(conn)
        saving = _contribution(json_body())
        if not conn.execute("select 1 from extra_goals where user_id = %s and id = %s", (user["id"], goal_id)).fetchone():
            raise ApiError(404, "not_found")
        _save_extra_saving(conn, user, goal_id, saving)
    return jsonify(ok=True), 201


@bp.delete("/goals/<uuid:goal_id>/savings/<uuid:saving_id>")
def remove_extra_saving(goal_id: UUID, saving_id: UUID):
    with connect() as conn:
        removed = conn.execute("delete from extra_contributions where user_id = %s and goal_id = %s and id = %s",
                               (require_user(conn)["id"], goal_id, saving_id)).rowcount
    if not removed:
        raise ApiError(404, "not_found")
    return jsonify(ok=True)


@bp.put("/goal-style")
def set_goal_style():
    with connect() as conn:
        user = require_user(conn)
        colour, icon = _style(json_body())
        _need_goal(conn, user)
        conn.execute("update goals set colour = %s, icon = %s where user_id = %s", (colour, icon, user["id"]))
    return jsonify(ok=True)


@bp.put("/goal-order")
def set_goal_order():
    """The goals from the most important one: "main" and the ids of the others."""
    with connect() as conn:
        user = require_user(conn)
        order = json_body().get("order")
        if not isinstance(order, list) or len(order) > MAX_EXTRA_GOALS + 1:
            raise ValidationError("order", "a list of goals")
        for priority, goal_id in enumerate(order):
            if goal_id == "main":
                conn.execute("update goals set priority = %s where user_id = %s", (priority, user["id"]))
            else:
                conn.execute("update extra_goals set priority = %s where user_id = %s and id = %s",
                             (priority, user["id"], _uuid({"id": goal_id})))
    return jsonify(ok=True)


@bp.post("/goal-archive")
def archive_main_goal():
    """Move the main goal, with its savings, to the other goals as an archived one. Its plan and rejections end."""
    with connect() as conn:
        user = require_user(conn)
        new_id = _uuid(json_body())
        _need_goal(conn, user)
        conn.execute("insert into extra_goals (user_id, id, name, target_agorot, initial_saved_agorot, deadline, colour, icon,"
                     " priority, archived) select user_id, %s, name, target_agorot, initial_saved_agorot, deadline, colour,"
                     " icon, priority, true from goals where user_id = %s", (new_id, user["id"]))
        conn.execute("insert into extra_contributions (user_id, goal_id, id, amount_agorot, saved_on, created_at)"
                     " select user_id, %s, id, amount_agorot, saved_on, created_at from contributions where user_id = %s",
                     (new_id, user["id"]))
        conn.execute("delete from goals where user_id = %s", (user["id"],))  # copied above, in the same transaction
    return jsonify(ok=True)


@bp.get("/history")
def list_history():
    with connect() as conn:
        user = require_user(conn)
        _record_month(conn, user)  # so data entered before this table existed is kept from now on
        rows = conn.execute("select month, income_agorot, expenses from monthly_history where user_id = %s order by month",
                            (user["id"],)).fetchall()
    return jsonify(history=[{"month": r["month"].strftime("%Y-%m"), "income": r["income_agorot"], "expenses": r["expenses"]}
                            for r in rows])


@bp.put("/history/<month>")
def correct_month(month: str):
    """Correct a month that is over (D22). Only that month changes: not the current budget and not other months."""
    with connect() as conn:
        user = require_user(conn)
        body = json_body()
        start, income, expenses = _past_month({**body, "month": month})
        one_time = [_gift(g) for g in _list(body, "oneTime")]
        removed = body.get("removed", [])
        if not isinstance(removed, list):
            raise ValidationError("removed", "a list is required")
        removed = [_uuid({"id": value}) for value in removed]
        _record_month(conn, user)
        limits = conn.execute(f"select min(month) as first, {THIS_MONTH} as current from monthly_history where user_id = %s",
                              (user["id"],)).fetchone()
        if not limits or not limits["first"] or not limits["first"] <= start < limits["current"]:
            raise ValidationError("month", "a month that is over and is in the history")
        # A later month without its own record shows the one before it: give it one first, so it stays as it was.
        conn.execute("insert into monthly_history (user_id, month, income_agorot, expenses)"
                     " select user_id, (%(start)s::date + interval '1 month')::date, income_agorot, expenses"
                     " from monthly_history where user_id = %(id)s and month <= %(start)s order by month desc limit 1"
                     " on conflict (user_id, month) do nothing", {"id": user["id"], "start": start})
        conn.execute("insert into monthly_history (user_id, month, income_agorot, expenses) values (%s, %s, %s, %s)"
                     " on conflict (user_id, month) do update set income_agorot = excluded.income_agorot,"
                     " expenses = excluded.expenses", (user["id"], start, income, Jsonb(expenses)))
        in_month = "user_id = %s and id = %s and date_trunc('month', paid_on) = %s::date"
        for gift_id, name, amount, _, category, kind in one_time:  # the date stays as it was
            conn.execute(f"update gifts set name = %s, amount_agorot = %s, category = %s, kind = %s where {in_month}",
                         (name, amount, category, kind, user["id"], gift_id, start))
        for gift_id in removed:
            conn.execute(f"delete from gifts where {in_month}", (user["id"], gift_id, start))
    return jsonify(ok=True)


@bp.get("/income")
def get_income():
    with connect() as conn:
        row = conn.execute("select monthly_income_agorot from budgets where user_id = %s",
                           (require_user(conn)["id"],)).fetchone()
    return jsonify(income=row["monthly_income_agorot"] if row else 0)


@bp.put("/income")
def set_income():
    with connect() as conn:
        user = require_user(conn)
        income = _agorot(json_body(), "income")
        _ensure_incomes(conn, user)
        conn.execute("delete from income_sources where user_id = %s and kind = 'fixed'", (user["id"],))
        if income:
            conn.execute("insert into income_sources (user_id, id, category, amount_agorot, kind)"
                         " values (%s, gen_random_uuid(), 'other', %s, 'fixed')", (user["id"], income))
        _save_income(conn, user, income)
        _record_month(conn, user)
    return jsonify(income=income)


@bp.get("/incomes")
def list_incomes():
    with connect() as conn:
        user = require_user(conn)
        _ensure_incomes(conn, user)
        rows = conn.execute("select id, name, category, amount_agorot, kind, received_on from income_sources"
                            " where user_id = %s order by created_at, id", (user["id"],)).fetchall()
    return jsonify(incomes=[{"id": r["id"], "name": r["name"], "category": r["category"], "amount": r["amount_agorot"],
                             "kind": r["kind"], "date": r["received_on"] and r["received_on"].isoformat()} for r in rows])


@bp.put("/incomes/<uuid:income_id>")
def save_income_source(income_id: UUID):
    with connect() as conn:
        user = require_user(conn)
        income = _income({**json_body(), "id": str(income_id)})
        _ensure_incomes(conn, user)
        others = conn.execute("select count(*) as n from income_sources where user_id = %s and id <> %s",
                              (user["id"], income_id)).fetchone()["n"]
        if others >= MAX_INCOMES:
            raise ValidationError("id", "too many incomes")
        _save_income_source(conn, user, income)
        _sync_income(conn, user)
    return jsonify(ok=True)


@bp.delete("/incomes/<uuid:income_id>")
def remove_income_source(income_id: UUID):
    with connect() as conn:
        user = require_user(conn)
        _ensure_incomes(conn, user)
        removed = conn.execute("delete from income_sources where user_id = %s and id = %s", (user["id"], income_id)).rowcount
        if removed:
            _sync_income(conn, user)
    if not removed:
        raise ApiError(404, "not_found")
    return jsonify(ok=True)


@bp.get("/expenses")
def list_expenses():
    with connect() as conn:
        rows = conn.execute('select id, name, amount_agorot as amount, kind, category, due_day as "dueDay" from expenses'
                            " where user_id = %s order by created_at, id", (require_user(conn)["id"],)).fetchall()
    return jsonify(expenses=[_public_expense(row) for row in rows])


@bp.post("/expenses")
def add_expense():
    with connect() as conn:
        user = require_user(conn)
        row = conn.execute("insert into expenses (user_id, name, amount_agorot, kind, category, due_day) values (%s, %s, %s, %s, %s, %s)"
                           ' returning id, name, amount_agorot as amount, kind, category, due_day as "dueDay"',
                           (user["id"], *_expense(json_body()))).fetchone()
        _record_month(conn, user)
    return jsonify(expense=_public_expense(row)), 201


@bp.put("/expenses/<uuid:expense_id>")
def update_expense(expense_id: UUID):
    with connect() as conn:
        user = require_user(conn)
        row = conn.execute("update expenses set name = %s, amount_agorot = %s, kind = %s, category = %s, due_day = %s"
                           " where id = %s and user_id = %s"
                           ' returning id, name, amount_agorot as amount, kind, category, due_day as "dueDay"',
                           (*_expense(json_body()), expense_id, user["id"])).fetchone()
        if row:
            _record_month(conn, user)
    if not row:
        raise ApiError(404, "not_found")
    return jsonify(expense=_public_expense(row))


@bp.delete("/expenses/<uuid:expense_id>")
def remove_expense(expense_id: UUID):
    with connect() as conn:
        user = require_user(conn)
        _record_month(conn, user)  # a first record must still include the expense being removed
        removed = conn.execute("delete from expenses where id = %s and user_id = %s", (expense_id, user["id"])).rowcount
        if removed:
            _record_month(conn, user)
    if not removed:
        raise ApiError(404, "not_found")
    return jsonify(ok=True)


@bp.get("/category-budgets")
def list_category_budgets():
    with connect() as conn:
        rows = conn.execute("select category, amount_agorot from category_budgets where user_id = %s",
                            (require_user(conn)["id"],)).fetchall()
    return jsonify(budgets={row["category"]: row["amount_agorot"] for row in rows})


def _save_category_budget(conn, user: dict, category: str, amount: int) -> None:
    """0 means no budget for this category."""
    if not amount:
        conn.execute("delete from category_budgets where user_id = %s and category = %s", (user["id"], category))
        return
    conn.execute("insert into category_budgets (user_id, category, amount_agorot) values (%s, %s, %s)"
                 " on conflict (user_id, category) do update set amount_agorot = excluded.amount_agorot",
                 (user["id"], category, amount))


@bp.put("/category-budgets/<category>")
def set_category_budget(category: str):
    with connect() as conn:
        user = require_user(conn)
        _save_category_budget(conn, user, _category(category), _agorot(json_body(), "amount"))
    return jsonify(ok=True)


def _gift(body: dict) -> tuple[UUID, str, int, date, str, str]:
    """A one-time expense with its date (D20, D21). A present sends no category or kind."""
    kind = body.get("kind", "flexible")
    if kind not in KINDS:
        raise ValidationError("kind", "essential or flexible")
    return (_uuid(body), _name(body), _agorot(body, "amount", minimum=1), parse_date(body.get("date"), "date"),
            _category(body.get("category", "presents")), kind)


def _save_gift(conn, user: dict, gift: tuple) -> None:
    """The same id twice is one gift."""
    conn.execute("insert into gifts (user_id, id, name, amount_agorot, paid_on, category, kind) values (%s, %s, %s, %s, %s, %s, %s)"
                 " on conflict (user_id, id) do nothing", (user["id"], *gift))


@bp.get("/gifts")
def list_gifts():
    with connect() as conn:
        rows = conn.execute("select id, name, amount_agorot, paid_on, category, kind from gifts where user_id = %s"
                            " order by paid_on, created_at, id", (require_user(conn)["id"],)).fetchall()
    return jsonify(gifts=[{"id": r["id"], "name": r["name"], "amount": r["amount_agorot"], "date": r["paid_on"].isoformat(),
                           "category": r["category"], "kind": r["kind"]}
                          for r in rows])


@bp.post("/gifts")
def add_gift():
    with connect() as conn:
        user = require_user(conn)
        _save_gift(conn, user, _gift(json_body()))
    return jsonify(ok=True), 201


@bp.delete("/gifts/<uuid:gift_id>")
def remove_gift(gift_id: UUID):
    with connect() as conn:
        removed = conn.execute("delete from gifts where id = %s and user_id = %s",
                               (gift_id, require_user(conn)["id"])).rowcount
    if not removed:
        raise ApiError(404, "not_found")
    return jsonify(ok=True)


@bp.get("/goal")
def get_goal():
    with connect() as conn:
        row = conn.execute("select name, target_agorot, initial_saved_agorot, deadline from goals where user_id = %s",
                           (require_user(conn)["id"],)).fetchone()
    return jsonify(goal=row and {"name": row["name"], "target": row["target_agorot"],
                                 "initialSaved": row["initial_saved_agorot"], "deadline": row["deadline"].isoformat()})


@bp.put("/goal")
def set_goal():
    with connect() as conn:
        user = require_user(conn)
        goal = _goal(json_body())
        _save_goal(conn, user, goal)
    return jsonify(goal={**goal, "deadline": goal["deadline"].isoformat()})


@bp.get("/contributions")
def list_contributions():
    with connect() as conn:
        rows = conn.execute("select id, amount_agorot, saved_on from contributions where user_id = %s"
                            " order by saved_on, created_at, id", (require_user(conn)["id"],)).fetchall()
    return jsonify(contributions=[_public_contribution(row) for row in rows])


@bp.post("/contributions")
def add_contribution():
    """The same id twice is one saving (D7): the second request changes nothing and returns the first one."""
    with connect() as conn:
        user = require_user(conn)
        contribution_id, amount, saved_on = _contribution(json_body())
        _need_goal(conn, user)
        added = conn.execute("insert into contributions (user_id, id, amount_agorot, saved_on) values (%s, %s, %s, %s)"
                             " on conflict (user_id, id) do nothing",
                             (user["id"], contribution_id, amount, saved_on)).rowcount
        row = conn.execute("select id, amount_agorot, saved_on from contributions where user_id = %s and id = %s",
                           (user["id"], contribution_id)).fetchone()
    return jsonify(contribution=_public_contribution(row)), 201 if added else 200


@bp.delete("/contributions/<uuid:contribution_id>")
def remove_contribution(contribution_id: UUID):
    with connect() as conn:
        removed = conn.execute("delete from contributions where id = %s and user_id = %s",
                               (contribution_id, require_user(conn)["id"])).rowcount
    if not removed:
        raise ApiError(404, "not_found")
    return jsonify(ok=True)


@bp.get("/plan")
def get_plan():
    with connect() as conn:
        row = conn.execute("select monthly_agorot, start_on from plans where user_id = %s",
                           (require_user(conn)["id"],)).fetchone()
    return jsonify(plan=row and {"monthly": row["monthly_agorot"], "start": row["start_on"].isoformat()})


@bp.put("/plan")
def confirm_plan():
    """Save the plan the user confirmed, with its goal amount, deadline and reduced expenses: everything or nothing."""
    with connect() as conn:
        user = require_user(conn)
        body = json_body()
        plan, target, deadline = _plan(body), _agorot(body, "target", minimum=1), parse_date(body.get("deadline"), "deadline")
        changes = [_change(c) for c in _list(body, "changes")]
        _need_goal(conn, user)
        conn.execute("update goals set target_agorot = %s, deadline = %s where user_id = %s", (target, deadline, user["id"]))
        for expense_id, before, after in changes:
            # Only a flexible expense (rule 3) that still has the amount the user saw.
            if not conn.execute("update expenses set amount_agorot = %s where id = %s and user_id = %s"
                                " and kind = 'flexible' and amount_agorot = %s",
                                (after, expense_id, user["id"], before)).rowcount:
                raise ApiError(409, "expenses_changed")
        _save_plan(conn, user, plan)
        _record_month(conn, user)
    return jsonify(plan={"monthly": plan[0], "start": plan[1].isoformat()})


@bp.delete("/plan")
def remove_plan():
    with connect() as conn:
        conn.execute("delete from plans where user_id = %s", (require_user(conn)["id"],))
    return jsonify(ok=True)


@bp.get("/rejections")
def list_rejections():
    with connect() as conn:
        rows = conn.execute("select kind as type, fingerprint from rejections where user_id = %s order by kind",
                            (require_user(conn)["id"],)).fetchall()
    return jsonify(rejections=rows)


@bp.put("/rejections/<kind>")
def reject_suggestion(kind: str):
    with connect() as conn:
        user = require_user(conn)
        rejection = _rejection(kind, json_body().get("fingerprint"))
        _need_goal(conn, user)
        _save_rejection(conn, user, rejection)
    return jsonify(ok=True)


@bp.post("/import")
def import_budget():
    """Copy a guest budget into an account that has no data yet. Everything is saved, or nothing is."""
    with connect() as conn:
        user = require_user(conn)
        body = json_body()
        income, goal, plan = _agorot(body, "income"), body.get("goal"), body.get("plan")
        for field, value in (("goal", goal), ("plan", plan)):
            if value is not None and not isinstance(value, dict):
                raise ValidationError(field, "an object or null is required")
        expenses, goal = [_expense(e) for e in _list(body, "expenses")], None if goal is None else _goal(goal)
        contributions = [_contribution(c) for c in _list(body, "contributions")]
        plan = None if plan is None else _plan(plan)
        rejections = [_rejection(r.get("type"), r.get("fingerprint")) for r in _list(body, "rejections")]
        budgets = body.get("categoryBudgets", {})
        if not isinstance(budgets, dict):
            raise ValidationError("categoryBudgets", "an object is required")
        budgets = [(_category(category), _agorot(budgets, category)) for category in budgets]
        gifts = [_gift(g) for g in _list(body, "gifts")]
        settings = [_category_setting(c) for c in _list(body, "categories")]
        history = [_past_month(m) for m in _list(body, "history")]
        extra = [(_extra_goal(g), [_contribution(c) for c in _list(g, "contributions")]) for g in _list(body, "extraGoals")]
        wishes = [_wish(w) for w in _list(body, "wishlist")[:MAX_WISHES]]
        challenges = [_challenge(c) for c in _list(body, "challenges")[:MAX_CHALLENGES]]
        incomes = [_income(i) for i in _list(body, "incomes")[:MAX_INCOMES]]
        if incomes:
            income = sum(i[3] for i in incomes if i[4] == "fixed")
            if income > MAX_AMOUNT_AGOROT:
                raise ValidationError("incomes", "the total income is too high")
        style = body.get("goalStyle")
        if style is not None:
            if not isinstance(style, dict):
                raise ValidationError("goalStyle", "an object is required")
            style = (*_style(style), style.get("priority", 0) if type(style.get("priority", 0)) is int else 0)
        if goal is None and (contributions or plan or rejections):
            raise ValidationError("goal", "savings and plans need a goal")
        conn.execute("select 1 from users where id = %s for update", (user["id"],))  # two copies at once wait in line
        used = conn.execute("select exists (select 1 from expenses where user_id = %(id)s)"
                            " or exists (select 1 from goals where user_id = %(id)s)"
                            " or exists (select 1 from extra_goals where user_id = %(id)s)"
                            " or exists (select 1 from wishlist where user_id = %(id)s)"
                            " or exists (select 1 from income_sources where user_id = %(id)s)"
                            " or exists (select 1 from budgets where user_id = %(id)s and monthly_income_agorot > 0)"
                            " as used", {"id": user["id"]}).fetchone()["used"]
        if used:
            raise ApiError(409, "account_not_empty")
        _save_income(conn, user, income)
        for source in incomes:
            _save_income_source(conn, user, source)
        if expenses:
            names, amounts, kinds, categories, due_days = map(list, zip(*expenses))
            # The list is shown by created_at, so each row is a microsecond later than the one before it.
            conn.execute("insert into expenses (user_id, name, amount_agorot, kind, category, due_day, created_at)"
                         " select %s, name, amount, kind, category, due_day, now() + place * interval '1 microsecond'"
                         " from unnest(%s::text[], %s::bigint[], %s::text[], %s::text[], %s::smallint[])"
                         " with ordinality as e(name, amount, kind, category, due_day, place)",
                         (user["id"], names, amounts, kinds, categories, due_days))
        for gift in gifts:
            _save_gift(conn, user, gift)
        for setting in settings:
            _save_category_setting(conn, user, setting)
        for category, amount in budgets:
            _save_category_budget(conn, user, category, amount)
        if goal:
            _save_goal(conn, user, goal)
        if contributions:
            ids, amounts, dates = map(list, zip(*contributions))
            conn.execute("insert into contributions (user_id, id, amount_agorot, saved_on, created_at)"
                         " select %s, id, amount, saved_on, now() + place * interval '1 microsecond'"
                         " from unnest(%s::uuid[], %s::bigint[], %s::date[]) with ordinality as c(id, amount, saved_on, place)"
                         " on conflict (user_id, id) do nothing", (user["id"], ids, amounts, dates))
        if goal and style:
            conn.execute("update goals set colour = %s, icon = %s, priority = %s where user_id = %s", (*style, user["id"]))
        for challenge in challenges:
            _save_challenge(conn, user, challenge)
        for wish in wishes:
            _save_wish(conn, user, wish)
        for extra_goal, savings in extra:
            _save_extra_goal(conn, user, extra_goal)
            for saving in savings:
                _save_extra_saving(conn, user, extra_goal[0], saving)
        if plan:
            _save_plan(conn, user, plan)
        for rejection in rejections:
            _save_rejection(conn, user, rejection)
        for month, month_income, month_expenses in history:  # only months that are over; this month comes from the data
            conn.execute("insert into monthly_history (user_id, month, income_agorot, expenses)"
                         f" select %s, %s::date, %s, %s where %s::date < {THIS_MONTH} on conflict (user_id, month) do nothing",
                         (user["id"], month, month_income, Jsonb(month_expenses), month))
        _record_month(conn, user)
    return jsonify(ok=True), 201
