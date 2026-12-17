// Runs the extension's sync engine on the PWA's store, one run at a time.
import { runSync } from "../lib/sync-engine.js";
import { createSyncState } from "../lib/sync-state.js";

// locks: Web Locks (serialises across tabs); without it an in-page chain is used.
export function createSyncer({ store, folder, area, locks = globalThis.navigator?.locks, now = Date.now }) {
  const state = createSyncState(area);
  let chain = Promise.resolve();
  let queued = null; // a run that has been requested but not started yet
  const serial = (fn) => {
    if (locks) return locks.request("snippet-sync", fn);
    const p = chain.then(fn);
    chain = p.catch(() => {});
    return p;
  };

  return {
    // opts.resolve: "folder" | "local" answers the mass-change guard. Calls made while a run is still queued share it.
    run(opts = {}) {
      if (!opts.resolve && queued) return queued;
      const p = serial(async () => {
        if (queued === p) queued = null;
        const st = await state.get();
        return runSync({ store, folder, state, now, resolve: opts.resolve ?? null, firstLink: st.lastSync === null });
      });
      if (!opts.resolve) queued = p;
      return p;
    },
    state: () => state.get(),
    markLinked: ({ id, name }) => state.set({ linked: true, backend: "dropbox", account: name, accountId: id }),
  };
}
