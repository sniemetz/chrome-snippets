import { test } from "node:test";
import assert from "node:assert/strict";
import { withSnippetLock, _lockCount } from "../extension/lib/snippet-lock.js";

const tick = () => new Promise((r) => setTimeout(r, 0));

test("same id: mutual exclusion and FIFO", async () => {
  const log = [];
  let active = 0, max = 0;
  const job = (n, ms) => withSnippetLock("a", async () => {
    active++; max = Math.max(max, active); log.push("s" + n);
    await new Promise((r) => setTimeout(r, ms));
    log.push("e" + n); active--;
  });
  await Promise.all([job(1, 15), job(2, 1), job(3, 1)]);
  assert.equal(max, 1);
  assert.deepEqual(log, ["s1", "e1", "s2", "e2", "s3", "e3"]);
});

test("a rejecting holder does not block later holders and its error propagates", async () => {
  const bad = withSnippetLock("b", async () => { throw new Error("boom"); });
  const good = withSnippetLock("b", async () => "ok");
  await assert.rejects(bad, /boom/);
  assert.equal(await good, "ok");
});

test("returns the value of fn", async () => {
  assert.equal(await withSnippetLock("c", () => 42), 42);
});

test("map entry is cleaned up when idle", async () => {
  await withSnippetLock("d", async () => {});
  await withSnippetLock("e", async () => { throw new Error("x"); }).catch(() => {});
  await tick(); await tick();
  assert.equal(_lockCount(), 0);
});

test("different ids run concurrently", async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const order = [];
  const slow = withSnippetLock("x", async () => { await gate; order.push("x"); });
  await withSnippetLock("y", async () => { order.push("y"); });
  assert.deepEqual(order, ["y"]);
  release(); await slow;
  assert.deepEqual(order, ["y", "x"]);
});
