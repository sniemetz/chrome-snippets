import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { createStore } from "../extension/lib/store.js";
import { createDropbox } from "../extension/lib/dropbox.js";
import { DropboxAuthError } from "../extension/lib/dropbox-auth.js";
import { fakeDropbox } from "./helpers/fake-dropbox.js";
import { memArea } from "./helpers/mem-area.js";
import { openDb, createArea } from "../pwa/js/idb.js";
import { createSyncer } from "../pwa/js/sync.js";

let clockMs;
const clock = () => (clockMs += 1000);
const input = (name, content = "c", over = {}) => ({ name, content, tags: [], type: "text", ...over });

async function world() {
  clockMs = 1_700_000_000_000;
  const dbx = fakeDropbox();
  const device = async (kind) => {
    const area = kind === "ext" ? memArea() : createArea(await openDb(new IDBFactory()));
    const store = createStore(area, { now: clock });
    const auth = { authErr: null, hasLink: async () => true, accessToken: async () => { if (auth.authErr) throw auth.authErr; return dbx.currentToken(); } };
    const folder = createDropbox({ fetch: dbx.fetch, auth, sleep: async () => {} });
    return { store, auth, syncer: createSyncer({ store, folder, area, locks: null, now: clock }) };
  };
  return { dbx, ext: await device("ext"), phone: await device("phone") };
}
const all = async (d) => (await d.store.list()).map(({ id, name, content, tags, type }) => ({ id, name, content, tags, type })).sort((a, b) => a.id.localeCompare(b.id));
const same = async (a, b) => assert.deepEqual(await all(a), await all(b));
const sync = async (...ds) => { for (const d of ds) assert.equal((await d.syncer.run()).status, "ok"); };

test("a snippet created on the phone reaches the extension, and the reverse", async () => {
  const { ext, phone } = await world();
  await phone.store.add(input("From phone", "p", { tags: ["a"], type: "md" }));
  await ext.store.add(input("From ext", "e"));
  await sync(phone, ext, phone);
  await same(ext, phone);
  assert.equal((await ext.store.listMeta()).length, 2);
});

for (const [label, firstWriter, expected] of [["the phone edits later", "ext", "phone edit"], ["the extension edits later", "phone", "ext edit"]]) {
  test(`both edit the same snippet: ${label}, so its edit wins on both`, async () => {
    const { ext, phone } = await world();
    const sn = await ext.store.add(input("Shared", "base"));
    await sync(ext, phone);
    const first = firstWriter === "ext" ? ext : phone, second = first === ext ? phone : ext;
    await first.store.update(sn.id, input("Shared", `${first === ext ? "ext" : "phone"} edit`));
    await second.store.update(sn.id, input("Shared", `${second === ext ? "ext" : "phone"} edit`));
    await sync(ext, phone, ext, phone);
    await same(ext, phone);
    assert.equal((await ext.store.get(sn.id)).content, expected);
  });
}

test("edit on one side beats a delete on the other; both end identical", async () => {
  const { ext, phone } = await world();
  await ext.store.add(input("Keeper", "k")); // deleting the only snippet would trip the guard (local-empty)
  const sn = await ext.store.add(input("Doomed", "base"));
  await sync(ext, phone);
  await ext.store.remove(sn.id);
  await phone.store.update(sn.id, input("Doomed", "edited"));
  await sync(ext, phone, ext, phone);
  await same(ext, phone);
  assert.equal((await phone.store.get(sn.id)).content, "edited");
});

test("a delete on the phone removes the file and the extension's copy", async () => {
  const { dbx, ext, phone } = await world();
  await ext.store.add(input("Keeper", "k")); // deleting the only snippet would trip the guard (local-empty)
  const sn = await ext.store.add(input("Gone", "x"));
  await sync(ext, phone);
  await phone.store.remove(sn.id);
  await sync(phone, ext);
  assert.equal(dbx.files.size, 1);
  assert.deepEqual((await ext.store.listMeta()).map((m) => m.name), ["Keeper"]);
});

test("same name on both sides: one is renamed 'Name (2)', stores identical", async () => {
  const { ext, phone } = await world();
  await ext.store.add(input("Same", "one"));
  await phone.store.add(input("Same", "two"));
  await sync(ext, phone, ext, phone);
  await same(ext, phone);
  assert.deepEqual((await ext.store.listMeta()).map((m) => m.name), ["Same", "Same (2)"]);
});

test("mass-change guard: an emptied phone asks first; Dropbox version restores, this device deletes the files", async () => {
  for (const [resolve, files] of [["folder", 3], ["local", 0]]) {
    const { dbx, phone } = await world();
    for (const n of ["a", "b", "c"]) await phone.store.add(input(n));
    await sync(phone);
    await phone.store.removeMany((await phone.store.listMeta()).map((m) => m.id));
    const r = await phone.syncer.run();
    assert.equal(r.status, "needs-decision");
    assert.equal(dbx.files.size, 3);
    assert.equal((await phone.syncer.run({ resolve })).status, "ok");
    assert.equal(dbx.files.size, files);
    assert.equal((await phone.store.listMeta()).length, resolve === "folder" ? 3 : 0);
  }
});

test("offline or revoked right after a local edit: the edit stays and the next good run pushes it", async () => {
  const { dbx, ext, phone } = await world();
  const sn = await phone.store.add(input("Note", "v1"));
  await sync(phone, ext);
  await phone.store.update(sn.id, input("Note", "v2"));
  dbx.failNext("network");
  dbx.failNext("network");
  assert.equal((await phone.syncer.run()).status, "error");
  assert.equal((await phone.store.get(sn.id)).content, "v2");
  phone.auth.authErr = new DropboxAuthError("revoked");
  const r = await phone.syncer.run();
  assert.equal(r.status, "paused");
  assert.equal((await phone.syncer.state()).code, "SIGNIN_NEEDED");
  phone.auth.authErr = null;
  await sync(phone, ext);
  assert.equal((await ext.store.get(sn.id)).content, "v2");
});

test("a rich snippet round-trips byte for byte through a phone-side tag edit", async () => {
  const { dbx, ext, phone } = await world();
  const content = '<p>Grüße <b>fett</b> 😀</p><ul><li>a&amp;b</li></ul><p><a href="https://example.com/?x=1&amp;y=2">l</a></p>';
  const sn = await ext.store.add(input("Rich", content, { type: "rich" }));
  await sync(ext, phone);
  const p = await phone.store.get(sn.id);
  await phone.store.update(sn.id, { name: p.name, content: p.content, tags: ["t"], type: p.type });
  await sync(phone, ext);
  assert.equal(JSON.parse(dbx.files.get(`/${sn.id}.json`).text).content, content);
  assert.equal((await ext.store.get(sn.id)).content, content);
  assert.deepEqual((await ext.store.get(sn.id)).tags, ["t"]);
});

test("two run() calls made together run once", async () => {
  const { dbx, phone } = await world();
  await phone.store.add(input("A"));
  const [a, b] = [phone.syncer.run(), phone.syncer.run()];
  assert.equal(a, b);
  await a;
  assert.equal(dbx.calls.filter((c) => c.url.endsWith("/files/list_folder")).length, 1);
});

test("markLinked records the account in the sync state", async () => {
  const { phone } = await world();
  await phone.syncer.markLinked({ id: "dbid:AAA", name: "Ada" });
  const st = await phone.syncer.state();
  assert.deepEqual([st.linked, st.account, st.accountId], [true, "Ada", "dbid:AAA"]);
});

test("a run requested while another is running still happens afterwards, so an edit saved mid-sync is pushed", async () => {
  const { dbx, ext, phone } = await world();
  await sync(phone); // link
  const first = phone.syncer.run();
  await phone.store.add(input("Saved mid-sync", "m"));
  const second = phone.syncer.run();
  await Promise.all([first, second]);
  await sync(ext);
  assert.deepEqual((await ext.store.listMeta()).map((m) => m.name), ["Saved mid-sync"]);
});
