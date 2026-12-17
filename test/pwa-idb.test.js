import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { openDb, createArea, createSnippetDb } from "../pwa/js/idb.js";
import { memArea } from "./helpers/mem-area.js";

const fresh = async () => openDb(new IDBFactory());
const sn = (id, over = {}) => ({ id, name: `n-${id}`, content: "c", tags: ["t"], type: "text", created: 1, modified: 2, ...over });

for (const [label, make] of [["memArea", async () => memArea()], ["IndexedDB area", async () => createArea(await fresh())]]) {
  test(`${label}: set, get by key and by list, get all`, async () => {
    const a = await make();
    await a.set({ x: { n: 1 }, y: "two", z: [3] });
    assert.deepEqual(await a.get("x"), { x: { n: 1 } });
    assert.deepEqual(await a.get(["y", "z", "missing"]), { y: "two", z: [3] });
    assert.deepEqual(await a.get(null), { x: { n: 1 }, y: "two", z: [3] });
  });
  test(`${label}: remove one key and a list`, async () => {
    const a = await make();
    await a.set({ x: 1, y: 2, z: 3 });
    await a.remove("x");
    await a.remove(["y", "nope"]);
    assert.deepEqual(await a.get(null), { z: 3 });
  });
  test(`${label}: stores a copy`, async () => {
    const a = await make();
    const v = { n: 1 };
    await a.set({ k: v });
    v.n = 2;
    assert.deepEqual((await a.get("k")).k, { n: 1 });
  });
}

test("snippet db: putMany then all", async () => {
  const db = createSnippetDb(await fresh());
  await db.putMany([sn("a"), sn("b")]);
  assert.deepEqual((await db.all()).map((s) => s.id).sort(), ["a", "b"]);
});
test("snippet db: putMany overwrites by id", async () => {
  const db = createSnippetDb(await fresh());
  await db.putMany([sn("a")]);
  await db.putMany([sn("a", { name: "changed" })]);
  const all = await db.all();
  assert.equal(all.length, 1);
  assert.equal(all[0].name, "changed");
});
test("snippet db: removeMany and clear", async () => {
  const db = createSnippetDb(await fresh());
  await db.putMany([sn("a"), sn("b"), sn("c")]);
  await db.removeMany(["a", "missing"]);
  assert.deepEqual((await db.all()).map((s) => s.id).sort(), ["b", "c"]);
  await db.clear();
  assert.deepEqual(await db.all(), []);
});
test("snippet db: empty putMany / removeMany are no-ops", async () => {
  const db = createSnippetDb(await fresh());
  await db.putMany([]);
  await db.removeMany([]);
  assert.deepEqual(await db.all(), []);
});
test("area and snippets share one database but not data", async () => {
  const idb = await fresh();
  await createArea(idb).set({ synced: { a: { modified: 1, fileModified: 2 } } });
  await createSnippetDb(idb).putMany([sn("a")]);
  assert.deepEqual(Object.keys(await createArea(idb).get(null)), ["synced"]);
  assert.equal((await createSnippetDb(idb).all()).length, 1);
});
