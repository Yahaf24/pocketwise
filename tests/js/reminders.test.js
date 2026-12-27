// Gentle reminders (D15). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { AWAY_DAYS, nudges } from "../../frontend/js/reminders.js";

test("a welcome back card only after a few days away", () => {
  assert.deepEqual(nudges({ daysAway: AWAY_DAYS - 1 }), []);
  assert.equal(nudges({ daysAway: AWAY_DAYS })[0].kind, "welcome");
});

test("progress is shown only while there is progress to show", () => {
  const goal = { daysAway: 0, goalName: "laptop", target: 600000 };
  assert.deepEqual(nudges({ ...goal, saved: 0 }), []);
  assert.deepEqual(nudges({ ...goal, saved: 600000 }), []);
  assert.match(nudges({ ...goal, saved: 150000 })[0].text, /25%/);
});
