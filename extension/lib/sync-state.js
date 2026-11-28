// Persisted sync state under chrome.storage.local key "sync".
const KEY = "sync";

export const INTERVALS = [{ min: 15 }, { min: 30 }, { min: 60 }, { min: 120 }, { min: 360 }, { min: 720 }];

export const defaultState = () => ({
  linked: false, intervalMin: 15, status: "ok", lastSync: null,
  message: "", code: "", skipped: 0, summary: null, decision: null, synced: {},
  backend: "dropbox", account: "", syncing: false,
});

export function createSyncState(area = globalThis.chrome?.storage?.local) {
  const read = async () => {
    const s = { ...defaultState(), ...((await area.get(KEY))[KEY] ?? {}) };
    if (!INTERVALS.some((i) => i.min === s.intervalMin)) s.intervalMin = 15;
    return s;
  };
  return {
    get: read,
    async set(patch) {
      const next = { ...(await read()), ...patch };
      await area.set({ [KEY]: next });
      return next;
    },
    clear: () => area.remove(KEY),
  };
}

// True when sync is stopped until the user acts (the toolbar badge shows "!").
export const needsAttention = (st) => st.linked && (st.status === "paused" || st.status === "needs-decision");
