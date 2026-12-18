import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore, StoreError } from "../extension/lib/store.js";
import { memArea } from "./helpers/mem-area.js";

function setup() {
  let t = 1000, n = 0;
  const area = memArea();
  const store = createStore(area, { now: () => t++, uuid: () => `id${++n}` });
  return { store, area };
}
const contentKeysRead = (area) => area.gets.flat().filter((k) => typeof k === "string" && k.startsWith("c:"));
const rejectsWith = (p, code) => assert.rejects(p, (e) => e instanceof StoreError && e.code === code);

test("list is empty when nothing stored", async () => {
  assert.deepEqual(await setup().store.list(), []);
});
test("add trims name, normalises tags, sets timestamps and id, returns full snippet", async () => {
  const { store } = setup();
  await store.add({ name: "A", content: "x", tags: ["Work"] });
  const b = await store.add({ name: "  B  ", content: "y", tags: ["work", " new "] });
  assert.equal(b.name, "B");
  assert.equal(b.content, "y");
  assert.deepEqual(b.tags, ["Work", "new"]);
  assert.equal(b.created, b.modified);
  assert.equal(b.id, "id2");
  assert.equal((await store.list()).length, 2);
});
test("add rejects whitespace-only name", async () => {
  await rejectsWith(setup().store.add({ name: "   ", content: "x", tags: [] }), "NAME_REQUIRED");
});
test("add rejects empty content", async () => {
  await rejectsWith(setup().store.add({ name: "a", content: "", tags: [] }), "CONTENT_REQUIRED");
});
test("add rejects duplicate name case-insensitively", async () => {
  const { store } = setup();
  await store.add({ name: "foo", content: "x", tags: [] });
  await rejectsWith(store.add({ name: "Foo", content: "y", tags: [] }), "DUPLICATE_NAME");
});
test("update with unchanged name succeeds, keeps created, bumps modified, refreshes preview", async () => {
  const { store } = setup();
  const a = await store.add({ name: "a", content: "x", tags: [] });
  const u = await store.update(a.id, { name: "a", content: "z\nline2", tags: [] });
  assert.equal(u.created, a.created);
  assert.ok(u.modified > a.modified);
  assert.equal((await store.get(a.id)).content, "z\nline2");
  assert.equal((await store.listMeta())[0].preview, "z line2");
});
test("update to another snippet's name rejects DUPLICATE_NAME", async () => {
  const { store } = setup();
  await store.add({ name: "a", content: "x", tags: [] });
  const b = await store.add({ name: "b", content: "x", tags: [] });
  await rejectsWith(store.update(b.id, { name: "A", content: "x", tags: [] }), "DUPLICATE_NAME");
});
test("update unknown id rejects NOT_FOUND", async () => {
  await rejectsWith(setup().store.update("nope", { name: "a", content: "x", tags: [] }), "NOT_FOUND");
});
test("remove deletes meta and content key", async () => {
  const { store, area } = setup();
  const a = await store.add({ name: "a", content: "x", tags: [] });
  await store.remove(a.id);
  assert.deepEqual(await store.listMeta(), []);
  assert.equal(`c:${a.id}` in area.data, false);
});
test("replaceAll and addMany keep meta and content in step, replaceAll drops old content keys", async () => {
  const { store, area } = setup();
  const old = await store.add({ name: "old", content: "o", tags: [] });
  await store.replaceAll([{ id: "1", name: "a", content: "x", tags: [], created: 0, modified: 0 }]);
  await store.addMany([{ id: "2", name: "b", content: "y", tags: [], created: 0, modified: 0 }]);
  assert.deepEqual((await store.list()).map((x) => x.id), ["1", "2"]);
  assert.equal(`c:${old.id}` in area.data, false);
});

// ---- large-library behaviour: content is read only for edit, paste, search ----
test("listMeta returns metadata with preview and never reads content keys", async () => {
  const { store, area } = setup();
  await store.add({ name: "a", content: "x".repeat(500), tags: ["t"] });
  area.gets.length = 0;
  const metas = await store.listMeta();
  assert.equal(metas[0].preview.length, 60);
  assert.equal(metas[0].content, undefined);
  assert.deepEqual(contentKeysRead(area), []);
});
test("add and update read no content keys", async () => {
  const { store, area } = setup();
  const a = await store.add({ name: "a", content: "x", tags: [] });
  await store.update(a.id, { name: "a", content: "y", tags: [] });
  assert.deepEqual(contentKeysRead(area), []);
});
test("get reads exactly one content key", async () => {
  const { store, area } = setup();
  const a = await store.add({ name: "a", content: "x", tags: [] });
  await store.add({ name: "b", content: "y", tags: [] });
  area.gets.length = 0;
  assert.equal((await store.get(a.id)).content, "x");
  assert.deepEqual(contentKeysRead(area), [`c:${a.id}`]);
});
test("search with empty query reads no content keys; tag filter case-insensitive", async () => {
  const { store, area } = setup();
  await store.add({ name: "b", content: "x", tags: ["Work"] });
  await store.add({ name: "a", content: "y", tags: ["home"] });
  area.gets.length = 0;
  assert.deepEqual((await store.search({ tag: "work" })).map((m) => m.name), ["b"]);
  assert.deepEqual((await store.search({})).map((m) => m.name), ["a", "b"]);
  assert.deepEqual(contentKeysRead(area), []);
});
test("search finds by name, tag and content, sorted, AND with tag", async () => {
  const { store } = setup();
  await store.add({ name: "Zed", content: "nothing", tags: [] });
  await store.add({ name: "alpha", content: "has NEEDLE inside", tags: ["x"] });
  await store.add({ name: "needle-name", content: "q", tags: [] });
  await store.add({ name: "c", content: "q", tags: ["needle-tag"] });
  const names = (r) => r.map((m) => m.name);
  assert.deepEqual(names(await store.search({ query: "needle" })), ["alpha", "c", "needle-name"]);
  assert.deepEqual(names(await store.search({ query: "needle", tag: "x" })), ["alpha"]);
});
test("search treats regex characters literally", async () => {
  const { store } = setup();
  await store.add({ name: "a", content: "call(x.*(", tags: [] });
  await store.add({ name: "b", content: "plain", tags: [] });
  assert.deepEqual((await store.search({ query: ".*(" })).map((m) => m.name), ["a"]);
});
test("search reads content in bounded chunks (max 25 keys per read), only for non-meta matches", async () => {
  const { store, area } = setup();
  for (let i = 0; i < 60; i++) await store.add({ name: `s${i}`, content: i === 59 ? "target" : "no", tags: [] });
  area.gets.length = 0;
  const r = await store.search({ query: "target" });
  assert.deepEqual(r.map((m) => m.name), ["s59"]);
  const contentReads = area.gets.filter((k) => Array.isArray(k) && k.some((x) => x.startsWith("c:")));
  assert.ok(contentReads.length >= 3);
  assert.ok(contentReads.every((k) => k.length <= 25));
  // a query that matches by name needs no content read for those snippets
  area.gets.length = 0;
  await store.search({ query: "s1" });
  const read = contentKeysRead(area).length;
  assert.ok(read < 60, `read ${read} content keys`);
});

test("listMeta is sorted by name case-insensitively (palette opens in manager order)", async () => {
  const { store } = setup();
  for (const n of ["b", "C", "a"]) await store.add({ name: n, content: "x", tags: [] });
  assert.deepEqual((await store.listMeta()).map((m) => m.name), ["a", "b", "C"]);
});

// ---- tag operations (meta only) ----
const addTagged = async (store, name, tags) => store.add({ name, content: "x", tags });
const tagsOf = async (store) => Object.fromEntries((await store.listMeta()).map((m) => [m.name, m.tags]));

test("renameTag changes the tag on all snippets and returns the count", async () => {
  const { store } = setup();
  await addTagged(store, "s1", ["a"]);
  await addTagged(store, "s2", ["a", "b"]);
  await addTagged(store, "s3", ["c"]);
  assert.equal(await store.renameTag("a", "z"), 2);
  assert.deepEqual(await tagsOf(store), { s1: ["z"], s2: ["z", "b"], s3: ["c"] });
});
test("renameTag merges into an existing tag, existing spelling wins, no duplicates", async () => {
  const { store } = setup();
  await addTagged(store, "s1", ["Foo", "Bar"]);
  await addTagged(store, "s2", ["foo"]);
  await store.renameTag("Foo", "bar");
  assert.deepEqual(await tagsOf(store), { s1: ["Bar"], s2: ["Bar"] });
});
test("renameTag allows a case-only change", async () => {
  const { store } = setup();
  await addTagged(store, "s1", ["foo"]);
  assert.equal(await store.renameTag("foo", "Foo"), 1);
  assert.deepEqual(await tagsOf(store), { s1: ["Foo"] });
});
test("renameTag rejects an empty or whitespace target and writes nothing", async () => {
  const { store, area } = setup();
  await addTagged(store, "s1", ["a"]);
  let sets = 0;
  const orig = area.set;
  area.set = async (o) => { sets++; return orig(o); };
  await rejectsWith(store.renameTag("a", "   "), "TAG_REQUIRED");
  assert.equal(sets, 0);
});
test("renameTag of an unknown tag returns 0 and does not write", async () => {
  const { store, area } = setup();
  await addTagged(store, "s1", ["a"]);
  let sets = 0;
  const orig = area.set;
  area.set = async (o) => { sets++; return orig(o); };
  assert.equal(await store.renameTag("nope", "z"), 0);
  assert.equal(sets, 0);
});
test("deleteTag removes case-insensitively and returns the count", async () => {
  const { store } = setup();
  await addTagged(store, "s1", ["Work", "b"]);
  await addTagged(store, "s2", ["c"]);
  assert.equal(await store.deleteTag("work"), 1);
  assert.deepEqual(await tagsOf(store), { s1: ["b"], s2: ["c"] });
  assert.equal(await store.deleteTag("missing"), 0);
});
test("tag operations read no content keys", async () => {
  const { store, area } = setup();
  await addTagged(store, "s1", ["a"]);
  area.gets.length = 0;
  await store.renameTag("a", "b");
  await store.deleteTag("b");
  assert.deepEqual(contentKeysRead(area), []);
});

const sn = (id, name, o = {}) => ({ id, name, content: `c-${id}`, tags: [], type: "text", created: 5, modified: 6, attachments: [], ...o });

test("renameTag bumps modified only on changed snippets", async () => {
  const { store } = setup();
  const a = await store.add({ name: "a", content: "x", tags: ["t"] });
  const b = await store.add({ name: "b", content: "y", tags: ["u"] });
  await store.renameTag("t", "z");
  const m = Object.fromEntries((await store.listMeta()).map((x) => [x.id, x]));
  assert.ok(m[a.id].modified > a.modified);
  assert.equal(m[b.id].modified, b.modified);
});
test("deleteTag bumps modified only on changed snippets", async () => {
  const { store } = setup();
  const a = await store.add({ name: "a", content: "x", tags: ["t"] });
  const b = await store.add({ name: "b", content: "y", tags: ["u"] });
  await store.deleteTag("t");
  const m = Object.fromEntries((await store.listMeta()).map((x) => [x.id, x]));
  assert.ok(m[a.id].modified > a.modified);
  assert.equal(m[b.id].modified, b.modified);
});
test("upsertMany inserts new and replaces existing by id, preserving id/created/modified", async () => {
  const { store } = setup();
  const a = await store.add({ name: "a", content: "x", tags: [] });
  await store.upsertMany([sn(a.id, "a2", { content: "new" }), sn("p9", "p")]);
  const all = await store.list();
  assert.equal(all.length, 2);
  assert.deepEqual(all.find((s) => s.id === a.id), sn(a.id, "a2", { content: "new" }));
  assert.deepEqual(all.find((s) => s.id === "p9"), sn("p9", "p"));
});
test("upsertMany reads no content keys", async () => {
  const { store, area } = setup();
  await store.upsertMany([sn("p1", "p")]);
  await store.upsertMany([sn("p1", "p", { content: "z" })]);
  assert.deepEqual(contentKeysRead(area), []);
});
test("removeMany deletes metas and content keys, ignores unknown ids", async () => {
  const { store, area } = setup();
  await store.upsertMany([sn("p1", "p"), sn("p2", "q")]);
  await store.removeMany(["p1", "nope"]);
  assert.deepEqual((await store.listMeta()).map((m) => m.id), ["p2"]);
  assert.equal("c:p1" in area.data, false);
  assert.equal("c:p2" in area.data, true);
});

test("concurrent writes do not lose updates (add + upsertMany + removeMany + renameTag)", async () => {
  const { store } = setup();
  const a = await store.add({ name: "a", content: "x", tags: ["t"] });
  await Promise.all([
    store.add({ name: "b", content: "y", tags: [] }),
    store.upsertMany([sn("p1", "p")]),
    store.renameTag("t", "u"),
    store.upsertMany([sn("p2", "q")]),
    store.removeMany(["nope"]),
  ]);
  const metas = await store.listMeta();
  assert.deepEqual(metas.map((m) => m.name).sort(), ["a", "b", "p", "q"]);
  assert.deepEqual(metas.find((m) => m.id === a.id).tags, ["u"]);
});
test("a failing write does not block later writes", async () => {
  const { store } = setup();
  await assert.rejects(store.add({ name: "", content: "x", tags: [] }));
  await store.add({ name: "ok", content: "x", tags: [] });
  assert.equal((await store.listMeta()).length, 1);
});

test("add stores type html; get and listMeta carry it; default is text", async () => {
  const { store } = setup();
  const a = await store.add({ name: "H", content: "<b>x</b>", type: "html" });
  const b = await store.add({ name: "T", content: "y" });
  assert.equal(a.type, "html");
  assert.equal(b.type, "text");
  assert.equal((await store.get(a.id)).type, "html");
  assert.deepEqual((await store.listMeta()).map((m) => [m.name, m.type]).sort(), [["H", "html"], ["T", "text"]]);
});
test("update can change the type and bumps modified", async () => {
  const { store } = setup();
  const a = await store.add({ name: "A", content: "x" });
  const u = await store.update(a.id, { name: "A", content: "x", type: "html" });
  assert.equal(u.type, "html");
  assert.ok(u.modified > a.modified);
  assert.equal((await store.listMeta())[0].type, "html");
});
test("a stored meta without type reads as text (pre-1.3 data)", async () => {
  const { store, area } = setup();
  await area.set({ meta: [{ id: "o1", name: "Old", tags: [], preview: "p", created: 1, modified: 2 }], "c:o1": "p" });
  assert.equal((await store.listMeta())[0].type, "text");
  assert.equal((await store.get("o1")).type, "text");
  assert.equal((await store.list())[0].type, "text");
});
test("a bogus stored type reads as text", async () => {
  const { store, area } = setup();
  await area.set({ meta: [{ id: "o1", name: "Old", tags: [], type: "markdown", preview: "p", created: 1, modified: 2 }], "c:o1": "p" });
  assert.equal((await store.get("o1")).type, "text");
});
test("list (export path) and upsertMany keep type", async () => {
  const { store } = setup();
  await store.upsertMany([{ id: "u1", name: "U", content: "<i>", tags: [], type: "html", created: 1, modified: 2 }]);
  assert.equal((await store.list())[0].type, "html");
  assert.equal((await store.listMeta())[0].type, "html");
});

test("rich type is stored and read back by get, listMeta and list", async () => {
  const { store } = setup();
  const a = await store.add({ name: "R", content: "<p>x</p>", type: "rich" });
  assert.equal(a.type, "rich");
  assert.equal((await store.get(a.id)).type, "rich");
  assert.equal((await store.listMeta())[0].type, "rich");
  assert.equal((await store.list())[0].type, "rich");
});

test("rich snippet: the preview is the derived plain text; search matches the stored HTML", async () => {
  const { store } = setup();
  await store.add({ name: "R", content: '<p>Hello <b>world</b></p><p><a href="https://e.com">link</a></p>', type: "rich" });
  assert.equal((await store.listMeta())[0].preview, "Hello world link (https://e.com)");
  assert.equal((await store.search({ query: "world" })).length, 1);
  assert.equal((await store.search({ query: "href" })).length, 1);
  assert.equal((await store.search({ query: "<b>" })).length, 1);
});
test("search: a 1-character query matches names and tags only; 2 characters also scan content", async () => {
  const { store } = setup();
  await store.add({ name: "Alpha", content: "xyz body", tags: ["t"] });
  assert.equal((await store.search({ query: "x" })).length, 0);
  assert.equal((await store.search({ query: "a" })).length, 1); // name
  assert.equal((await store.search({ query: "xy" })).length, 1); // content
});

test("md type is stored and read back by get, listMeta and list", async () => {
  const { store } = setup();
  const a = await store.add({ name: "M", content: "# T", type: "md" });
  assert.equal(a.type, "md");
  assert.equal((await store.get(a.id)).type, "md");
  assert.equal((await store.listMeta())[0].type, "md");
  assert.equal((await store.list())[0].type, "md");
});

const ATT = [{ name: "Passport scan.pdf", id: "id:1", size: 10 }];
test("add and upsertMany keep attachments; get/list/listMeta return them; default []", async () => {
  const { store } = setup();
  const a = await store.add({ name: "A", content: "x", tags: [], attachments: ATT });
  const b = await store.add({ name: "B", content: "y", tags: [] });
  assert.deepEqual(a.attachments, ATT);
  assert.deepEqual((await store.get(a.id)).attachments, ATT);
  assert.deepEqual((await store.get(b.id)).attachments, []);
  assert.deepEqual((await store.list()).map((s) => s.attachments), [ATT, []]);
  assert.deepEqual((await store.listMeta()).map((s) => s.attachments), [ATT, []]);
  await store.upsertMany([{ id: "z", name: "Z", content: "c", tags: [], type: "text", created: 1, modified: 2, attachments: ATT }]);
  assert.deepEqual((await store.get("z")).attachments, ATT);
});
test("update without attachments keeps the existing ones", async () => {
  const { store } = setup();
  const a = await store.add({ name: "A", content: "x", tags: [], attachments: ATT });
  const u = await store.update(a.id, { name: "A2", content: "x2", tags: [] });
  assert.deepEqual(u.attachments, ATT);
  assert.deepEqual((await store.get(a.id)).attachments, ATT);
});
test("setAttachments leaves modified untouched; false for unknown id", async () => {
  const { store } = setup();
  const a = await store.add({ name: "A", content: "x", tags: [] });
  assert.equal(await store.setAttachments(a.id, ATT), true);
  const g = await store.get(a.id);
  assert.deepEqual(g.attachments, ATT);
  assert.equal(g.modified, a.modified);
  assert.equal(await store.setAttachments("nope", ATT), false);
});
test("search matches attachment file name without reading content", async () => {
  const { store, area } = setup();
  await store.add({ name: "A", content: "x", tags: [], attachments: ATT });
  assert.deepEqual((await store.search({ query: "passport" })).map((s) => s.name), ["A"]);
  assert.deepEqual(contentKeysRead(area), []);
});

test("legacy meta without attachments reads back as [] everywhere", async () => {
  const { store, area } = setup();
  await area.set({ meta: [{ id: "L1", name: "Legacy", tags: ["t"], type: "text", preview: "x", created: 1, modified: 2 }], "c:L1": "legacy body" });
  assert.deepEqual((await store.listMeta())[0].attachments, []);
  assert.deepEqual((await store.search({ query: "leg" }))[0].attachments, []);
  assert.deepEqual((await store.search({ query: "" }))[0].attachments, []);
  assert.deepEqual((await store.get("L1")).attachments, []);
  assert.deepEqual((await store.list())[0].attachments, []);
});
test("renameTag, deleteTag, addMany, replaceAll and upsertMany keep attachments", async () => {
  const { store } = setup();
  const a = await store.add({ name: "A", content: "x", tags: ["t"], attachments: ATT });
  await store.renameTag("t", "u");
  assert.deepEqual((await store.get(a.id)).attachments, ATT);
  await store.deleteTag("u");
  assert.deepEqual((await store.get(a.id)).attachments, ATT);
  await store.addMany([{ id: "m1", name: "M", content: "c", tags: [], type: "text", created: 1, modified: 2, attachments: ATT }]);
  assert.deepEqual((await store.get("m1")).attachments, ATT);
  await store.upsertMany([{ id: "m1", name: "M", content: "c2", tags: [], type: "text", created: 1, modified: 2, attachments: ATT }]);
  assert.deepEqual((await store.get("m1")).attachments, ATT);
  await store.replaceAll(await store.list());
  assert.deepEqual((await store.get("m1")).attachments, ATT);
  assert.deepEqual((await store.get(a.id)).attachments, ATT);
});
