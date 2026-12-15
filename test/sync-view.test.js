import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pausedView, pausedStatusText, linkedView, unlinkText, statusText, snippetCountText, skippedText, summaryLines,
  conflictView, intervalLabel, signinErrorText,
} from "../extension/lib/sync-view.js";
import { makeT } from "./helpers/i18n.js";

const t = makeT("en");

test("paused: sign-in action; the text is always the localized one (legacy stored text is ignored)", () => {
  assert.deepEqual(pausedView({ code: "SIGNIN_NEEDED" }, t), { text: "Sign in to Dropbox again", actionLabel: "Sign in", action: "signin" });
  assert.equal(pausedView({ message: "legacy english text" }, t).text, "Sign in to Dropbox again");
  assert.equal(pausedStatusText({ message: "x" }, t), "Sign in to Dropbox again");
});
test("unlink wording", () => {
  assert.match(unlinkText(t), /^Unlink Dropbox\?/);
});
test("label falls back when account missing or empty", () => {
  assert.equal(linkedView({}, t).label, "Dropbox: connected");
  assert.equal(linkedView({ account: "" }, t).label, "Dropbox: connected");
  assert.equal(linkedView({ account: "a@b.c" }, t).label, "Dropbox: a@b.c");
});
test("statusText: error and legacy error text both show the generic localized text", () => {
  assert.equal(statusText({ status: "error", code: "SYNC_FAILED", message: "boom" }, t), "Sync failed");
  assert.equal(statusText({ status: "error", message: "legacy" }, t), "Sync failed");
});
test("statusText: decision, paused, never, last sync", () => {
  assert.equal(statusText({ status: "needs-decision" }, t), "Sync stopped: decision needed");
  assert.equal(statusText({ status: "paused" }, t), "Sign in to Dropbox again");
  assert.equal(statusText({ status: "ok", lastSync: null }, t), "Not synced yet");
  assert.equal(statusText({ status: "ok", lastSync: 1000 }, t, () => "12:00"), "Last synced: 12:00");
});
test("snippetCountText puts the number after a label", () => {
  assert.equal(snippetCountText({ synced: { a: {}, b: {} } }, t), "Snippets: 2");
});
test("skippedText only for FILES_SKIPPED", () => {
  assert.equal(skippedText({ status: "ok", code: "FILES_SKIPPED", skipped: 2 }, t), "Files that could not be synced (will retry): 2");
  assert.equal(skippedText({ status: "ok", code: "" }, t), "");
});
test("summaryLines: first-sync counts as label: number lines; legacy text summary is ignored", () => {
  assert.deepEqual(summaryLines({ summary: { pulled: 1, pushed: 2, renamed: 0 } }, t), ["Added from Dropbox: 1", "Pushed to Dropbox: 2"]);
  assert.deepEqual(summaryLines({ summary: { pulled: 0, pushed: 0, renamed: 1 } }, t), ["Added from Dropbox: 0", "Pushed to Dropbox: 0", "Renamed: 1"]);
  assert.deepEqual(summaryLines({ summary: "1 added from Dropbox, 2 pushed" }, t), []);
  assert.deepEqual(summaryLines({ summary: null }, t), []);
});
test("conflictView keeps the count out of the explanation", () => {
  const v = conflictView(3, t);
  assert.equal(v.count, "Snippets in conflict: 3");
  assert.doesNotMatch(v.help, /\d/);
});
test("intervalLabel: minutes below an hour, hours from 60", () => {
  assert.deepEqual([15, 30, 60, 120, 360, 720].map((m) => intervalLabel(m, t)), ["15 min", "30 min", "1 h", "2 h", "6 h", "12 h"]);
});

import { signinInGate, codeCheck } from "../extension/lib/sync-view.js";
test("compact gate delegates Dropbox sign-in to the manager window", () => {
  assert.equal(signinInGate(true), "open-manager");
  assert.equal(signinInGate(false), "inline");
});
test("codeCheck trims and rejects empty", () => {
  assert.deepEqual(codeCheck("  abc \n"), { code: "abc" });
  assert.deepEqual(codeCheck("   "), { errorKey: "syncPasteCodeFirst" });
  assert.deepEqual(codeCheck(undefined), { errorKey: "syncPasteCodeFirst" });
});

import { codeApplies } from "../extension/lib/sync-view.js";
test("codeApplies: link only when unlinked, signin only when Dropbox is paused", () => {
  assert.equal(codeApplies({ linked: false }, "link"), true);
  assert.equal(codeApplies({ linked: true, backend: "dropbox", status: "ok" }, "link"), false);
  assert.equal(codeApplies({ linked: true, backend: "dropbox", status: "paused" }, "signin"), true);
  assert.equal(codeApplies({ linked: true, backend: "dropbox", status: "ok" }, "signin"), false);
  assert.equal(codeApplies({ linked: false }, "signin"), false);
  assert.equal(codeApplies({ linked: false }, null), false);
});

import { syncBusy, syncButtonView, unlinkDisabled, signinPending } from "../extension/lib/sync-view.js";
test("syncBusy: persisted flag or pending click", () => {
  assert.equal(syncBusy({ syncing: false }), false);
  assert.equal(syncBusy({ syncing: true }), true);
  assert.equal(syncBusy({}, true), true);
});
test("button and unlink states follow busy", () => {
  assert.deepEqual(syncButtonView(false, t), { label: "Sync now", disabled: false, spinner: false });
  assert.deepEqual(syncButtonView(true, t), { label: "Syncing...", disabled: true, spinner: true });
  assert.equal(unlinkDisabled(true), true);
  assert.equal(unlinkDisabled(false), false);
});

test("signinErrorText: known codes are localized, other errors keep their detail, no error uses the fallback", () => {
  assert.equal(signinErrorText({ ok: false, code: "NOT_LINKED", error: "Not linked to Dropbox" }, "syncSigninFailed", t), "Dropbox is not linked. Sign in from the sync panel.");
  assert.equal(signinErrorText({ ok: false, code: "ACCOUNT_MISMATCH", error: "x" }, "syncSigninFailed", t), "Signed in as a different Dropbox account. Unlink first to switch accounts.");
  assert.equal(signinErrorText({ ok: false, code: "ACCOUNT_UNVERIFIED", error: "x" }, "syncSigninFailed", t), "Could not verify the Dropbox account. Try again, or unlink first.");
  assert.equal(signinErrorText({ ok: false, error: "HTTP 400" }, "syncSigninFailed", t), "Dropbox sign-in failed: HTTP 400");
  assert.equal(signinErrorText({ ok: false }, "syncSigninFailed", t), "Dropbox sign-in failed");
});

test("signinPending: only the paused status", () => {
  assert.equal(signinPending({ status: "paused" }), true);
  for (const status of ["ok", "error", "needs-decision"]) assert.equal(signinPending({ status }), false);
});
test("Sync now is disabled (not spinning) while a sign-in is pending", () => {
  assert.deepEqual(syncButtonView(false, t, true), { label: "Sync now", disabled: true, spinner: false });
  assert.deepEqual(syncButtonView(true, t, true), { label: "Syncing...", disabled: true, spinner: true });
});

test("Unlink is disabled while the sign-in code field is open, and while busy", () => {
  assert.equal(unlinkDisabled(false, true), true);
  assert.equal(unlinkDisabled(false, false), false);
  assert.equal(unlinkDisabled(true, false), true);
});
