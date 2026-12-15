// Pure view decisions for the sync panel (no DOM), so they can be unit-tested.
// Every function that returns text takes the translate function `t` (see lib/i18n.js).
// Stored English text from older versions (state.message) is never shown as the primary text: codes decide.
import { k } from "./i18n.js";

// Paused banner.
export function pausedView(st, t) {
  return { text: t("syncSigninNeeded"), actionLabel: t("btnSignIn"), action: "signin" };
}

// Text of the status line when paused.
export const pausedStatusText = (st, t) => t("syncSigninNeeded");

// Header row of a linked panel.
export const linkedView = (st, t) => ({ label: t("syncLinkedAccount", [st.account || t("syncConnected")]) });

// Unlink confirmation wording.
export const unlinkText = (t) => t("syncUnlinkConfirm");

// Status line (without counts). formatTime(ms) -> text; the default follows the browser locale.
const defaultTime = (ms) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
export function statusText(st, t, formatTime = defaultTime) {
  if (st.status === "error") return t("syncFailed");
  if (st.status === "needs-decision") return t("syncWaitingDecision");
  if (st.status === "paused") return pausedStatusText(st, t);
  if (!st.lastSync) return t("syncNever");
  return t("syncLastTime", [formatTime(st.lastSync)]);
}
export const snippetCountText = (st, t) => t("syncSnippetCount", [String(Object.keys(st.synced ?? {}).length)]);
export const skippedText = (st, t) => (st.code === "FILES_SKIPPED" ? t("syncFilesSkipped", [String(st.skipped ?? 0)]) : "");

// First-sync result as separate "label: number" lines. A text summary stored by an older version is ignored.
export function summaryLines(st, t) {
  const s = st.summary;
  if (!s || typeof s !== "object") return [];
  const lines = [t("syncFirstPulled", [String(s.pulled)]), t("syncFirstPushed", [String(s.pushed)])];
  if (s.renamed) lines.push(t("syncFirstRenamed", [String(s.renamed)]));
  return lines;
}

// Conflict decision: the count is its own line; the explanation has no number in it.
export const conflictView = (n, t) => ({ count: t("syncConflictCount", [String(n)]), help: t("syncConflictHelp") });

// "15 min", "1 h": a number plus a short unit (no plural forms needed).
export const intervalLabel = (min, t) => (min < 60 ? t("intervalMinutes", [String(min)]) : t("intervalHours", [String(min / 60)]));

// Error text for a failed sign-in/link answer from the service worker ({ ok:false, code?, error? }).
// Known codes are localized; any other error keeps its (English) detail; without one the fallback key is used.
const SIGNIN_ERRORS = {
  NOT_LINKED: k("syncErrNotLinked"),
  ACCOUNT_UNVERIFIED: k("syncErrAccountUnverified"),
  ACCOUNT_MISMATCH: k("syncErrAccountMismatch"),
};
export function signinErrorText(res, fallbackKey, t) {
  if (res?.code && SIGNIN_ERRORS[res.code]) return t(SIGNIN_ERRORS[res.code]);
  if (res?.error) return t("syncSigninFailedDetail", [res.error]);
  return t(fallbackKey);
}

// Paused Dropbox sign-in needs a text field that must survive the toolbar popup closing (opening the Dropbox
// tab closes it), so the compact toolbar gate opens the manager window instead of signing in itself.
export const signinInGate = (compact) => (compact ? "open-manager" : "inline");

// Sync now button / Unlink guard. busy = a run is in flight (persisted `syncing` flag or a click not yet answered).
export const syncBusy = (st, clicked = false) => !!clicked || !!st.syncing;
// pending = a Dropbox sign-in is needed (paused): Sync now and the interval stay greyed out until it is done.
export const signinPending = (st) => st.status === "paused";
export const syncButtonView = (busy, t, pending = false) => ({ label: busy ? t("btnSyncing") : t("btnSyncNow"), disabled: !!busy || !!pending, spinner: !!busy });
// codeOpen = the sign-in paste field is open: Unlink waits until it is submitted or cancelled (Cancel brings it back).
export const unlinkDisabled = (busy, codeOpen = false) => !!busy || !!codeOpen;

// Does a pending/open paste field of this mode ("link"|"signin") still make sense for the current state?
export function codeApplies(st, mode) {
  if (mode === "link") return !st.linked;
  if (mode === "signin") return !!st.linked && st.status === "paused";
  return false;
}

// Code-paste step: returns the trimmed code or the message key to show (no request is sent for an empty code).
export function codeCheck(raw) {
  const code = String(raw ?? "").trim();
  return code ? { code } : { errorKey: k("syncPasteCodeFirst") };
}
