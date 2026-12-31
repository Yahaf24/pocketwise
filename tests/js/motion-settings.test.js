// The animation and sound settings are independent (D12). Run: node --test "tests/js/*.test.js"
import { test } from "node:test";
import assert from "node:assert/strict";

test("animations and sounds are turned off separately, and an old choice is kept", async () => {
  const saved = new Map([["pocketwise.celebrations", "off"]]); // turned off when there was one setting
  const before = ["localStorage", "document"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  const fake = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true });
  fake("localStorage", { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: (k) => saved.delete(k) });
  if (!globalThis.document) fake("document", { documentElement: { classList: { toggle() {} } } });
  try {
    const s = await import("../../frontend/js/motion-settings.js");
    const now = () => [s.celebrationsEnabled(), s.soundsEnabled()];
    assert.deepEqual(now(), [false, false]);
    s.setCelebrationsEnabled(true);
    assert.deepEqual(now(), [true, false]);
    s.setSoundsEnabled(true);
    s.setCelebrationsEnabled(false);
    assert.deepEqual(now(), [false, true]);
    saved.clear(); // a new visitor
    assert.deepEqual(now(), [true, true]);
    s.setCelebrationsEnabled(false);
    assert.deepEqual(now(), [false, true]);
    s.setCelebrationsEnabled(true);
    s.setSoundsEnabled(false);
    assert.deepEqual(now(), [true, false]);
  } finally {
    for (const [name, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
