import { test } from "node:test";
import assert from "node:assert/strict";
import { createAttachments } from "../extension/lib/attachments.js";
import { runSync } from "../extension/lib/sync-engine.js";
import { setup, sn } from "./helpers/sync-fakes.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Folder whose first manifest write (the attachments one) lands, then stalls before returning.
async function rig(extraLocal = [], sEdited = true) {
  const c = await setup({ local: [sn("S", { modified: sEdited ? 5 : 1 }), ...extraLocal], files: [sn("S", { modified: 1 }), ...extraLocal.map((s) => sn(s.id, { modified: 1 }))] });
  const synced = {};
  for (const id of ["S", ...extraLocal.map((s) => s.id)]) synced[id] = { modified: 1, fileModified: c.folder.files.get(id).fileModified };
  await c.state.set({ synced });
  let release;
  const gate = new Promise((r) => { release = r; });
  let landed;
  const landedP = new Promise((r) => { landed = r; });
  let armed = true;
  const realWrite = c.folder.write;
  c.folder.write = async (snippet) => {
    const res = await realWrite(snippet);
    if (armed) { armed = false; landed(); await gate; }
    return res;
  };
  c.folder.uploadAttachment = async (id, f) => ({ name: f.name, id: "id:" + f.name, size: f.size });
  c.folder.spaceUsage = async () => ({ used: 0, allocated: Infinity });
  const att = createAttachments({ folder: c.folder, store: c.store, isOnline: () => true, isLinked: async () => true });
  // Sync that takes its folder listing now but plans/acts only after `releaseList()` (a stale listing, as in a real overlap).
  let releaseList;
  const listGate = new Promise((r) => { releaseList = r; });
  let listed;
  const listedP = new Promise((r) => { listed = r; });
  const realList = c.folder.list;
  c.folder.list = async () => { const snap = await realList(); listed(); await listGate; return snap; };
  const sync = () => runSync({ store: c.store, folder: c.folder, state: c.state, now: c.now });
  return { c, att, sync, release, landedP, releaseList, listedP };
}

test("sync push of the same snippet cannot land between manifest write and setAttachments", async () => {
  const { c, att, sync, release, landedP, releaseList, listedP } = await rig();
  const syncing = sync();
  await listedP; // sync holds a listing from before the manifest write and plans a push
  const adding = att.add("S", [{ name: "a.pdf", size: 3 }]);
  await landedP; // manifest is on the remote, local store not updated yet
  releaseList();
  await wait(20);
  release();
  const [res, r] = await Promise.all([adding, syncing]);
  assert.equal(res.added.length, 1);
  assert.equal(r.status, "ok");
  assert.deepEqual(c.folder.files.get("S").snippet.attachments.map((a) => a.name), ["a.pdf"]);
  assert.deepEqual((await c.store.get("S")).attachments.map((a) => a.name), ["a.pdf"]);
});

test("sync of another snippet is not blocked by a held manifest lock", async () => {
  const { c, att, sync, release, landedP, releaseList, listedP } = await rig([sn("T", { modified: 7 })], false); // S unchanged in the listing: no sync action for it
  const syncing = sync();
  await listedP;
  const adding = att.add("S", [{ name: "a.pdf", size: 3 }]);
  await landedP; // S lock held, gate still closed
  releaseList();
  const r = await syncing; // T must still be pushed
  assert.equal(r.status, "ok");
  assert.equal(c.folder.files.get("T").snippet.modified, 7);
  release();
  await adding;
});
