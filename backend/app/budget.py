"""The logged-in user's income, expenses and goal. Every query is limited to the user from the session;
an id sent by the browser is never trusted on its own. All amounts are integer agorot."""
from uuid import UUID

from flask import Blueprint, jsonify

from pocketwise_engine.validation import KINDS, MAX_AMOUNT_AGOROT, ValidationError, parse_date, parse_name

from . import ApiError, connect, json_body
from .accounts import require_user

bp = Blueprint("budget", __name__, url_prefix="/api")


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


def _expense(body: dict) -> tuple[str, int, str]:
    name, amount, kind = _name(body), _agorot(body, "amount"), body.get("kind")
    if kind not in KINDS:
        raise ValidationError("kind", "essential or flexible")
    return name, amount, kind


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
        conn.execute("insert into budgets (user_id, monthly_income_agorot) values (%s, %s)"
                     " on conflict (user_id) do update set monthly_income_agorot = excluded.monthly_income_agorot",
                     (user["id"], income))
    return jsonify(income=income)


@bp.get("/expenses")
def list_expenses():
    with connect() as conn:
        rows = conn.execute("select id, name, amount_agorot as amount, kind from expenses where user_id = %s"
                            " order by created_at, id", (require_user(conn)["id"],)).fetchall()
    return jsonify(expenses=rows)


@bp.post("/expenses")
def add_expense():
    with connect() as conn:
        user = require_user(conn)
        row = conn.execute("insert into expenses (user_id, name, amount_agorot, kind) values (%s, %s, %s, %s)"
                           " returning id, name, amount_agorot as amount, kind",
                           (user["id"], *_expense(json_body()))).fetchone()
    return jsonify(expense=row), 201


@bp.put("/expenses/<uuid:expense_id>")
def update_expense(expense_id: UUID):
    with connect() as conn:
        user = require_user(conn)
        row = conn.execute("update expenses set name = %s, amount_agorot = %s, kind = %s where id = %s and user_id = %s"
                           " returning id, name, amount_agorot as amount, kind",
                           (*_expense(json_body()), expense_id, user["id"])).fetchone()
    if not row:
        raise ApiError(404, "not_found")
    return jsonify(expense=row)


@bp.delete("/expenses/<uuid:expense_id>")
def remove_expense(expense_id: UUID):
    with connect() as conn:
        removed = conn.execute("delete from expenses where id = %s and user_id = %s",
                               (expense_id, require_user(conn)["id"])).rowcount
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
        body = json_body()
        goal = {"name": _name(body), "target": _agorot(body, "target", minimum=1),
                "initialSaved": _agorot({"initialSaved": 0, **body}, "initialSaved"),
                "deadline": parse_date(body.get("deadline"), "deadline")}
        conn.execute("insert into goals (user_id, name, target_agorot, initial_saved_agorot, deadline)"
                     " values (%s, %s, %s, %s, %s) on conflict (user_id) do update set name = excluded.name,"
                     " target_agorot = excluded.target_agorot, initial_saved_agorot = excluded.initial_saved_agorot,"
                     " deadline = excluded.deadline", (user["id"], *goal.values()))
    return jsonify(goal={**goal, "deadline": goal["deadline"].isoformat()})
