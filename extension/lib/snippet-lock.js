// Per-snippet-id mutex: promise chain per id, FIFO. Not re-entrant (never nest the same id).
// Used by sync (per-snippet actions) and the attachment manifest write, so they never interleave.
const tails = new Map();

export function withSnippetLock(id, fn) {
  const prev = tails.get(id) ?? Promise.resolve();
  const run = prev.then(fn); // prev never rejects (tail swallows), so fn always runs after the previous holder
  const tail = run.then(() => {}, () => {});
  tails.set(id, tail);
  tail.then(() => { if (tails.get(id) === tail) tails.delete(id); });
  return run;
}

export function _lockCount() { return tails.size; } // tests only
