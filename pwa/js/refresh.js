// Read-side refresh (milestone 1): make the IndexedDB cache match the Dropbox folder. Milestone 2 replaces it with the sync engine.
import { FolderReadError } from "../lib/snippet-file.js";

const SYNCED = "synced"; // area key: { [id]: { modified, fileModified } }, the shape planSync uses

// folder = createDropbox() adapter. Returns counts. Rejects, with nothing applied, on a listing failure or any
// transport failure while reading; an invalid file is skipped (a cached older copy of it is kept).
export async function refreshRead({ folder, db, area, concurrency = 6 }) {
  const listing = await folder.list();
  const synced = (await area.get(SYNCED))[SYNCED] ?? {};
  const cached = await db.all();
  const cachedIds = new Set(cached.map((s) => s.id));

  const todo = listing.filter((f) => !cachedIds.has(f.id) || synced[f.id]?.fileModified !== f.fileModified);
  const results = new Array(todo.length).fill(null);
  let next = 0, failure = null;
  const worker = async () => {
    while (!failure && next < todo.length) {
      const i = next++;
      try {
        results[i] = await folder.read(todo[i].id);
      } catch (err) {
        if (err instanceof FolderReadError && !err.transport) continue; // invalid file: skip
        failure ??= err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, todo.length) }, worker));
  if (failure) throw failure;

  const counts = { added: 0, updated: 0, removed: 0, skipped: 0 };
  const toPut = [];
  const nextSynced = {};
  const listed = new Set(listing.map((f) => f.id));
  for (const [id, rec] of Object.entries(synced)) if (listed.has(id)) nextSynced[id] = rec;
  todo.forEach((f, i) => {
    const sn = results[i];
    if (!sn) { counts.skipped++; return; }
    toPut.push(sn);
    nextSynced[f.id] = { modified: sn.modified, fileModified: f.fileModified };
    if (cachedIds.has(f.id)) counts.updated++; else counts.added++;
  });
  const gone = cached.filter((s) => !listed.has(s.id)).map((s) => s.id);
  counts.removed = gone.length;

  await db.putMany(toPut);
  await db.removeMany(gone);
  await area.set({ [SYNCED]: nextSynced });
  return counts;
}
