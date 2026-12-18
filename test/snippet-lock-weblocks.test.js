import { test } from "node:test";
import assert from "node:assert/strict";

// Fake navigator.locks: exclusive per name, FIFO, rejection propagates and releases.
const held = new Map();
const names = [];
const fake = {
  request(name, fn) {
    names.push(name);
    const prev = held.get(name) ?? Promise.resolve();
    const run = prev.then(() => fn({ name }));
    held.set(name, run.then(() => {}, () => {}));
    return run;
  },
};
Object.defineProperty(globalThis.navigator, "locks", { value: fake, configurable: true });

// Two module instances stand for two contexts (service worker, extension page); only the Web Lock is shared.
const A = await import("../extension/lib/snippet-lock.js?ctx=a");
const B = await import("../extension/lib/snippet-lock.js?ctx=b");

test("uses Web Locks named snippet:<id>, shared by two module instances", async () => {
  const log = [];
  const job = (m, n, ms) => m.withSnippetLock("s1", async () => { log.push("s" + n); await new Promise((r) => setTimeout(r, ms)); log.push("e" + n); });
  await Promise.all([job(A, 1, 15), job(B, 2, 1), job(A, 3, 1)]);
  assert.deepEqual(log, ["s1", "e1", "s2", "e2", "s3", "e3"]);
  assert.ok(names.every((n) => n === "snippet:s1"));
  assert.equal(A._lockCount(), 0); // Map fallback unused
});

test("different ids do not block each other across contexts", async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const slow = A.withSnippetLock("x", () => gate);
  const v = await B.withSnippetLock("y", async () => "y");
  assert.equal(v, "y");
  release(); await slow;
});

test("rejection propagates and does not block later holders", async () => {
  const bad = A.withSnippetLock("r", async () => { throw new Error("boom"); });
  const good = B.withSnippetLock("r", async () => "ok");
  await assert.rejects(bad, /boom/);
  assert.equal(await good, "ok");
});
