import { test } from "node:test";
import assert from "node:assert/strict";
import { accountCheck, createSyncState, defaultState, INTERVALS } from "../extension/lib/sync-state.js";
import { memArea } from "./helpers/mem-area.js";

test("defaults when empty", async () => {
  assert.deepEqual(await createSyncState(memArea()).get(), defaultState());
  assert.deepEqual(defaultState(), { linked: false, intervalMin: 15, status: "ok", lastSync: null,
    message: "", code: "", skipped: 0, summary: null, decision: null, synced: {}, backend: "dropbox", account: "", accountId: "", syncing: false });
});
test("defaultState has backend dropbox and empty account", () => {
  assert.equal(defaultState().backend, "dropbox");
  assert.equal(defaultState().account, "");
});
test("set merges; get returns defaults plus patch", async () => {
  const st = createSyncState(memArea());
  await st.set({ linked: true, account: "f" });
  const r = await st.set({ status: "paused" });
  assert.equal(r.status, "paused");
  assert.deepEqual(await st.get(), { ...defaultState(), linked: true, account: "f", status: "paused" });
});
test("clear resets to defaults", async () => {
  const st = createSyncState(memArea());
  await st.set({ linked: true, synced: { a: { modified: 1, fileModified: 2 } } });
  await st.clear();
  assert.deepEqual(await st.get(), defaultState());
});
test("INTERVALS exact", () => {
  assert.deepEqual(INTERVALS.map((i) => i.min), [15, 30, 60, 120, 360, 720]);
});
test("unknown stored intervalMin falls back to 15", async () => {
  const area = memArea();
  await area.set({ sync: { linked: true, intervalMin: 7 } });
  assert.equal((await createSyncState(area).get()).intervalMin, 15);
});

import { needsAttention } from "../extension/lib/sync-state.js";
test("needsAttention: only a linked account that is paused or needs a decision", () => {
  const st = (o) => ({ ...defaultState(), ...o });
  assert.equal(needsAttention(st({ linked: true, status: "paused" })), true);
  assert.equal(needsAttention(st({ linked: true, status: "needs-decision" })), true);
  assert.equal(needsAttention(st({ linked: true, status: "ok" })), false);
  assert.equal(needsAttention(st({ linked: true, status: "error" })), false);
  assert.equal(needsAttention(st({ linked: false, status: "paused" })), false);
});

test("accountCheck: no account or no id is unverified", () => {
  assert.equal(accountCheck({ accountId: "dbid:A", account: "Ada" }, null), "unverified");
  assert.equal(accountCheck({ accountId: "dbid:A", account: "Ada" }, { id: "", name: "Ada" }), "unverified");
});
test("accountCheck: same id matches even when the name changed", () => {
  assert.equal(accountCheck({ accountId: "dbid:A", account: "Ada" }, { id: "dbid:A", name: "Ada L." }), "match");
});
test("accountCheck: different id mismatches even with the same name", () => {
  assert.equal(accountCheck({ accountId: "dbid:A", account: "Ada" }, { id: "dbid:B", name: "Ada" }), "mismatch");
});
test("accountCheck: legacy link (no id) adopts on the same name, else mismatches", () => {
  assert.equal(accountCheck({ accountId: "", account: "Ada" }, { id: "dbid:A", name: "Ada" }), "adopt");
  assert.equal(accountCheck({ accountId: "", account: "Ada" }, { id: "dbid:B", name: "Bob" }), "mismatch");
});
test("accountCheck: legacy adopt needs a non-empty name on both sides", () => {
  assert.equal(accountCheck({ accountId: "", account: "" }, { id: "dbid:A", name: "" }), "mismatch");
  assert.equal(accountCheck({ accountId: "", account: "Ada" }, { id: "dbid:A", name: "" }), "mismatch");
});
