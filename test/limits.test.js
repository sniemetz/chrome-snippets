import { test } from "node:test";
import assert from "node:assert/strict";
import { LARGE_SNIPPET_BYTES, contentBytes, largeWarning } from "../extension/lib/limits.js";

const msg = (n) => ({ kb: n });

test("threshold is 10000", () => assert.equal(LARGE_SNIPPET_BYTES, 10000));
test("contentBytes counts UTF-8 bytes", () => assert.equal(contentBytes("aé"), 3));
test("exactly 10000 bytes gives no warning", () => assert.equal(largeWarning("x".repeat(10000)), null));
test("10001 bytes warns with 10 kB", () => assert.deepEqual(largeWarning("x".repeat(10001)), msg(10)));
test("120000 bytes warns with 120 kB", () => assert.deepEqual(largeWarning("a".repeat(120000)), msg(120)));
test("multi-byte text counts bytes, not characters", () => {
  assert.equal(largeWarning("é".repeat(5000)), null);
  assert.deepEqual(largeWarning("é".repeat(5001)), msg(10));
});
