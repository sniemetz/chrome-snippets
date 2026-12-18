// Per-snippet-id mutex, not re-entrant (never nest the same id). Used by sync (service worker) and the
// attachment manifest write (popup/manager/PWA pages), so they never interleave.
// Across extension contexts: Web Locks ("snippet:<id>"). Fallback (no navigator.locks): in-context promise chain.
const tails = new Map();

function chainLock(id, fn) {
  const prev = tails.get(id) ?? Promise.resolve();
  const run = prev.then(fn); // prev never rejects (tail swallows), so fn always runs after the previous holder
  const tail = run.then(() => {}, () => {});
  tails.set(id, tail);
  tail.then(() => { if (tails.get(id) === tail) tails.delete(id); });
  return run;
}

export function withSnippetLock(id, fn) {
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request("snippet:" + id, fn) : chainLock(id, fn);
}

export function _lockCount() { return tails.size; } // tests only (fallback map)
