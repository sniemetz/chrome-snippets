import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { openDb, createArea } from "../pwa/js/idb.js";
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

test("openDb v2 upgrade: drops the milestone 1 snippets store and the synced key, keeps everything else", async () => {
  const factory = new IDBFactory();
  // a version 1 database as milestone 1 created it
  await new Promise((resolve, reject) => {
    const req = factory.open("snippets-pwa", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("kv");
      req.result.createObjectStore("snippets", { keyPath: "id" });
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(["kv", "snippets"], "readwrite");
      tx.objectStore("kv").put({ refresh: "R" }, "dropboxAuth");
      tx.objectStore("kv").put({ a: { modified: 1, fileModified: 2 } }, "synced");
      tx.objectStore("snippets").put(sn("a"));
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
  const db = await openDb(factory);
  assert.equal(db.version, 2);
  assert.deepEqual([...db.objectStoreNames], ["kv"]);
  assert.deepEqual(await createArea(db).get(null), { dropboxAuth: { refresh: "R" } });
});
test("openDb on a fresh database creates version 2 with only the kv store", async () => {
  const db = await fresh();
  assert.equal(db.version, 2);
  assert.deepEqual([...db.objectStoreNames], ["kv"]);
});
