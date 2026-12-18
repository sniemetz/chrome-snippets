import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultState } from "../extension/lib/sync-state.js";
import { syncStatus } from "../pwa/js/status.js";

const NOW = 1_700_000_000_000;
const MIN = 60_000;
const st = (over = {}) => ({ ...defaultState(), linked: true, lastSync: NOW - 5 * MIN, ...over });
const on = { online: true, now: NOW };

test("never synced", () => {
  const r = syncStatus(st({ lastSync: null }), on);
  assert.equal(r.kind, "never");
  assert.ok(r.text);
});
test("synced: just now, minutes, hours, days", () => {
  assert.deepEqual([syncStatus(st({ lastSync: NOW - 10_000 }), on).kind, syncStatus(st({ lastSync: NOW - 10_000 }), on).text], ["synced", "Synced just now"]);
  assert.equal(syncStatus(st(), on).text, "Synced 5 min ago");
  assert.equal(syncStatus(st({ lastSync: NOW - 3 * 60 * MIN }), on).text, "Synced 3 h ago");
  assert.equal(syncStatus(st({ lastSync: NOW - 50 * 60 * MIN }), on).text, "Synced 2 d ago");
});
test("syncing wins over a stale status", () => {
  assert.equal(syncStatus(st({ syncing: true, status: "error" }), on).kind, "syncing");
});
test("offline", () => {
  assert.equal(syncStatus(st(), { online: false, now: NOW }).kind, "offline");
});
test("paused with SIGNIN_NEEDED is reauth, even offline", () => {
  assert.equal(syncStatus(st({ status: "paused", code: "SIGNIN_NEEDED" }), on).kind, "reauth");
  assert.equal(syncStatus(st({ status: "paused", code: "SIGNIN_NEEDED" }), { online: false, now: NOW }).kind, "reauth");
});
test("error", () => {
  assert.equal(syncStatus(st({ status: "error", code: "SYNC_FAILED" }), on).kind, "error");
});
test("needs-decision carries the decision detail", () => {
  const decision = { conflicts: 7, threshold: 5, reason: "count" };
  const r = syncStatus(st({ status: "needs-decision", decision }), on);
  assert.equal(r.kind, "decision");
  assert.deepEqual(r.detail, decision);
});
test("skipped files add a count to a synced status", () => {
  const r = syncStatus(st({ code: "FILES_SKIPPED", skipped: 2 }), on);
  assert.equal(r.kind, "synced");
  assert.deepEqual(r.detail, { skipped: 2 });
  assert.equal(syncStatus(st(), on).detail, undefined);
});

import { syncBanner } from "../pwa/js/status.js";
test("syncBanner: a paused run asks to sign in again, an error says offline, ok and a pending decision show no banner", () => {
  assert.equal(syncBanner({ status: "paused" }), "reauth");
  assert.equal(syncBanner({ status: "error" }), "offline");
  assert.equal(syncBanner({ status: "ok" }), null);
  assert.equal(syncBanner({ status: "needs-decision" }), null);
});
