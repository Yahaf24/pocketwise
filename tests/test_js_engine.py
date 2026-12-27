"""The Python engine and its JavaScript copy (frontend/js/engine.js) must agree (D8).

tests/vectors.json covers the known cases; here both engines get the same random budgets.
"""
import json
import random
import shutil
import subprocess
from datetime import date, timedelta
from pathlib import Path

import pytest

from pocketwise_engine import Expense, Goal, assess, format_money, goal_light

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = """
import { readFileSync } from "node:fs";
import { assess, formatMoney, goalLight } from "./frontend/js/engine.js";
const cases = JSON.parse(readFileSync(0, "utf-8"));
console.log(JSON.stringify(cases.map((c) => {
  const result = assess(c.income, c.expenses, c.goal, c.today);
  return { result, balance: formatMoney(result.balance), light: goalLight(result.status) };
})));
"""


def random_case(rng):
    scale = rng.choice([100, 50_000, 1_000_000, 1_000_000_000])  # small, everyday and maximum amounts
    today = date(2026, 1, 1) + timedelta(days=rng.randrange(1500))
    target = rng.randint(1, scale)
    return {"income": rng.randint(0, scale), "today": today.isoformat(),
            "expenses": [{"name": f"e{i}", "amount": rng.randint(0, scale // 4), "kind": rng.choice(["essential", "flexible"])}
                         for i in range(rng.randrange(6))],
            "goal": {"target": target, "saved": rng.choice([0, rng.randint(0, target), target + 1]),
                     "deadline": (today + timedelta(days=rng.randint(-40, 2500))).isoformat()}}


def python_answer(case):
    goal = Goal("g", case["goal"]["target"], case["goal"]["saved"], date.fromisoformat(case["goal"]["deadline"]))
    result = assess(case["income"], [Expense(**e) for e in case["expenses"]], goal, date.fromisoformat(case["today"]))
    return {"result": result, "balance": format_money(result["balance"]), "light": goal_light(result["status"])}


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js not installed")
def test_both_engines_agree_on_random_budgets():
    rng = random.Random(55312)
    cases = [random_case(rng) for _ in range(3000)]
    run = subprocess.run(["node", "--input-type=module", "-e", SCRIPT], cwd=ROOT, input=json.dumps(cases),
                         capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0, run.stderr[-2000:]
    answers = json.loads(run.stdout)
    statuses = {a["result"]["status"] for a in answers}
    assert len(statuses) == 4, "the random budgets should reach every status"
    for case, answer in zip(cases, answers, strict=True):
        assert answer == python_answer(case), case
