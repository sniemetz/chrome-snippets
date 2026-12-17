import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { createDropbox } from "../extension/lib/dropbox.js";
import { fakeDropbox } from "./helpers/fake-dropbox.js";
import { openDb, createArea, createSnippetDb } from "../pwa/js/idb.js";
import { refreshRead } from "../pwa/js/refresh.js";

const uid = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const file = (n, o = {}) => JSON.stringify({ version: 1, id: uid(n), name: `n${n}`, content: `c${n}`, tags: ["t"], type: "text", created: 1, modified: 2, ...o });

async function setup({ wrapFetch = (f) => f } = {}) {
  const dbx = fakeDropbox();
  const auth = { hasLink: async () => true, accessToken: async () => dbx.currentToken() };
  const folder = createDropbox({ fetch: wrapFetch(dbx.fetch), auth, sleep: async () => {} });
  const idb = await openDb(new IDBFactory());
  const db = createSnippetDb(idb);
  const area = createArea(idb);
  const downloads = () => dbx.calls.filter((c) => c.url.endsWith("/files/download")).length;
  const refresh = (o) => refreshRead({ folder, db, area, ...o });
  return { dbx, db, area, refresh, downloads };
}
const ids = async (db) => (await db.all()).map((s) => s.id).sort();

test("first refresh caches every file and records synced state", async () => {
  const { dbx, db, area, refresh } = await setup();
  for (let n = 1; n <= 3; n++) dbx.put(uid(n), file(n));
  assert.deepEqual(await refresh(), { added: 3, updated: 0, removed: 0, skipped: 0 });
  assert.deepEqual(await ids(db), [uid(1), uid(2), uid(3)]);
  const { synced } = await area.get("synced");
  assert.equal(synced[uid(1)].modified, 2);
  assert.equal(typeof synced[uid(1)].fileModified, "number");
});

test("unchanged second refresh downloads nothing", async () => {
  const { dbx, refresh, downloads } = await setup();
  dbx.put(uid(1), file(1));
  await refresh();
  const before = downloads();
  assert.deepEqual(await refresh(), { added: 0, updated: 0, removed: 0, skipped: 0 });
  assert.equal(downloads(), before);
});

test("edited file is updated, deleted file is removed (cache and synced)", async () => {
  const { dbx, db, area, refresh } = await setup();
  dbx.put(uid(1), file(1));
  dbx.put(uid(2), file(2));
  await refresh();
  dbx.put(uid(1), file(1, { name: "renamed", modified: 9 }));
  dbx.files.delete(`/${uid(2)}.json`);
  assert.deepEqual(await refresh(), { added: 0, updated: 1, removed: 1, skipped: 0 });
  assert.deepEqual((await db.all()).map((s) => s.name), ["renamed"]);
  assert.deepEqual(Object.keys((await area.get("synced")).synced), [uid(1)]);
});

test("invalid files are skipped and the valid ones still load", async () => {
  const { dbx, db, refresh } = await setup();
  dbx.put(uid(1), file(1));
  dbx.put(uid(2), "not json {");
  dbx.put(uid(3), file(3, { version: 2 }));
  dbx.put(uid(4), file(5)); // content id differs from the file name
  assert.deepEqual(await refresh(), { added: 1, updated: 0, removed: 0, skipped: 3 });
  assert.deepEqual(await ids(db), [uid(1)]);
});

test("a network failure while listing rejects and leaves the cache alone", async () => {
  const { dbx, db, area, refresh } = await setup();
  dbx.put(uid(1), file(1));
  await refresh();
  const before = await area.get("synced");
  dbx.files.delete(`/${uid(1)}.json`);
  dbx.failNext("network");
  dbx.failNext("network");
  await assert.rejects(refresh());
  assert.deepEqual(await ids(db), [uid(1)]);
  assert.deepEqual(await area.get("synced"), before);
});

test("a network failure while downloading rejects and applies nothing", async () => {
  const { dbx, db, area, refresh } = await setup({
    wrapFetch: (f) => async (url, init) => {
      if (url.endsWith("/files/download") && JSON.parse(init.headers["Dropbox-API-Arg"]).path.includes(uid(2))) throw new TypeError("Failed to fetch");
      return f(url, init);
    },
  });
  dbx.put(uid(1), file(1));
  dbx.put(uid(2), file(2));
  await assert.rejects(refresh());
  assert.deepEqual(await ids(db), []);
  assert.deepEqual(await area.get("synced"), {});
});

test("downloads run with bounded concurrency and survive a 429", async () => {
  let inflight = 0, max = 0, injected = false;
  const { dbx, db, refresh } = await setup({
    wrapFetch: (f) => async (url, init) => {
      const dl = url.endsWith("/files/download");
      if (dl && !injected) { injected = true; dbx.failNext(429, { "Retry-After": "0" }); }
      if (dl) { inflight++; max = Math.max(max, inflight); await new Promise((r) => setTimeout(r, 2)); }
      try { return await f(url, init); } finally { if (dl) inflight--; }
    },
  });
  for (let n = 1; n <= 50; n++) dbx.put(uid(n), file(n));
  assert.equal((await refresh()).added, 50);
  assert.equal((await db.all()).length, 50);
  assert.ok(max > 1 && max <= 6, `max in flight ${max}`);
});
