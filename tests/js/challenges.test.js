// Saving challenges (D26). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { badges, endOf, longestRun, progress, suggest } from "../../frontend/js/challenges-data.js";

const base = { type: "save", period: "week", start: "2026-12-01", target: 10000, completedOn: null, checkins: [] };
const none = { oneTime: [], savings: [] };
const spent = (date, amount, kind = "flexible") => ({ date, amount, kind });

test("a saving challenge counts only what was saved inside it", () => {
  const savings = [{ date: "2026-11-30", amount: 9000 }, { date: "2026-12-02", amount: 4000 }];
  const p = progress(base, { oneTime: [], savings }, "2026-12-03");
  assert.deepEqual([p.status, p.current, p.percent, p.daysLeft], ["active", 4000, 40, 5]);
  assert.equal(progress(base, { oneTime: [], savings: [...savings, { date: "2026-12-04", amount: 6000 }] }, "2026-12-04").status, "done");
  assert.equal(progress(base, { oneTime: [], savings }, "2026-12-08").status, "missed");
});

test("limits look at flexible expenses only, and succeed when the period ends", () => {
  const c = { ...base, type: "flex" };
  const oneTime = [spent("2026-12-02", 8000), spent("2026-12-03", 90000, "essential")];
  assert.equal(progress(c, { ...none, oneTime }, "2026-12-07").status, "active");
  assert.equal(progress(c, { ...none, oneTime }, "2026-12-08").status, "done");
  assert.equal(progress(c, { ...none, oneTime: [...oneTime, spent("2026-12-04", 3000)] }, "2026-12-05").status, "missed");
  assert.equal(progress({ ...c, type: "count", target: 1 }, { ...none, oneTime }, "2026-12-08").status, "done");
});

test("a streak counts days in a row, spending or a check-in", () => {
  assert.equal(longestRun(["2026-12-31", "2027-01-01", "2027-01-03", "2027-01-01"]), 2);
  const c = { ...base, type: "streak", target: 7, checkins: ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"] };
  assert.equal(progress(c, none, "2026-12-07").current, 6);
  assert.equal(progress(c, { ...none, oneTime: [spent("2026-12-01", 500)] }, "2026-12-07").status, "done");
  assert.equal(endOf(c), "2026-12-14");
});

test("a saving challenge never asks more than the free money", () => {
  const data = { balance: 3000, oneTime: [] };
  assert.deepEqual(suggest("save", "month", data, "2026-12-01"), { target: 3000, max: 3000 });
  assert.deepEqual(suggest("save", "week", data, "2026-12-01"), { target: 700, max: 700 });
  assert.equal(suggest("save", "week", { ...data, balance: -100 }, "2026-12-01").max, 0);
});

test("badges follow completed challenges", () => {
  const earned = (list) => badges(list).filter((b) => b.earned).map((b) => b.id);
  assert.deepEqual(earned([base]), []);
  assert.deepEqual(earned([{ ...base, completedOn: "2026-12-05", name: "x" }]), ["first", "save", "personal"]);
});
