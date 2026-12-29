// Reward Yourself (D20). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";
import { giftLimit, giftsFor, isFree } from "../../frontend/js/gift.js";

test("the suggested budget follows the tiers", () => {
  const limits = [5000, 10000, 10001, 30000, 30001, 60000, 60001, 100000, 100001].map(giftLimit);
  assert.deepEqual(limits, [2000, 2000, 5000, 5000, 10000, 10000, 15000, 15000, 25000]);
});

test("never more than the free money, and nothing when there is none", () => {
  assert.equal(giftLimit(500), 500);
  assert.equal(giftLimit(0), 0);
  assert.equal(giftLimit(-5000), 0);
});

test("only ideas that fit, or free ones", () => {
  assert.ok(giftsFor(2000).every(([, , , from]) => from <= 20));
  assert.ok(giftsFor(500).every(([, , , from, to]) => from === 0 && to === 0));
});

test("free presents are known, so no payment is asked for them", () => {
  assert.ok(giftsFor(0).every(([, name]) => isFree(name)));
  assert.ok(giftsFor(25000).every(([, name]) => !isFree(name)));
});
