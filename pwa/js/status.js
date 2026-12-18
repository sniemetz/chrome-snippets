// Sync status line: pure, from the sync record (see extension/lib/sync-state.js) plus online state and the clock.
import { t } from "./strings.js";

const MIN = 60_000;

function ago(ms) {
  const min = Math.floor(ms / MIN);
  if (min < 1) return t("syncedNow");
  if (min < 60) return t("syncedMin", { n: min });
  const h = Math.floor(min / 60);
  if (h < 48) return t("syncedHours", { n: h });
  return t("syncedDays", { n: Math.floor(h / 24) });
}

// -> { kind: "synced" | "syncing" | "offline" | "reauth" | "error" | "decision" | "never", text, detail? }
export function syncStatus(state, { online, now }) {
  if (state.syncing) return { kind: "syncing", text: t("syncing") };
  if (state.status === "needs-decision") return { kind: "decision", text: t("syncDecisionStatus"), detail: state.decision ?? undefined };
  if (state.status === "paused" && state.code === "SIGNIN_NEEDED") return { kind: "reauth", text: t("syncReauthStatus") };
  if (!online) return { kind: "offline", text: t("syncOffline") };
  if (state.status === "error") return { kind: "error", text: t("syncError") };
  if (!state.lastSync) return { kind: "never", text: t("syncNever") };
  const out = { kind: "synced", text: ago(Math.max(0, now - state.lastSync)) };
  if (state.code === "FILES_SKIPPED" && state.skipped) out.detail = { skipped: state.skipped };
  return out;
}

// Banner after a sync run (runSync returns its status instead of throwing): "reauth" | "offline" | null.
export function syncBanner(result) {
  if (result.status === "paused") return "reauth";
  if (result.status === "error") return "offline";
  return null;
}
