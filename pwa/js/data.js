// The PWA's data layer: the extension's snippet store running on the IndexedDB key/value area.
// Area keys: "meta" (list), "c:<id>" (content), "sync" (sync state), plus tokens, account and sign-in state.
import { createStore } from "../lib/store.js";

export function createData(area) {
  const allKeys = async () => (area.keys ? area.keys() : Object.keys(await area.get(null)));
  return {
    store: createStore(area),

    // Everything derived from Dropbox: snippets, their content and the sync records (also the milestone 1 "synced" key).
    // Keeps tokens, the account and sign-in state.
    async wipeCache() {
      const doomed = (await allKeys()).filter((k) => k === "meta" || k === "sync" || k === "synced" || k.startsWith("c:"));
      if (doomed.length) await area.remove(doomed);
    },

    // Sign-out: everything this app stored.
    async clearAll() {
      const keys = await allKeys();
      if (keys.length) await area.remove(keys);
    },
  };
}
