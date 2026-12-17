import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { openDb, createArea } from "../pwa/js/idb.js";
import { createData } from "../pwa/js/data.js";

const fresh = async () => {
  const area = createArea(await openDb(new IDBFactory()));
  return { area, ...createData(area) };
};
const input = (name, content = "c", over = {}) => ({ name, content, tags: [], type: "text", ...over });

test("the extension's store works on the IndexedDB area: add, get, listMeta, search", async () => {
  const { store } = await fresh();
  const a = await store.add(input("Alpha", "first body", { tags: ["x"] }));
  await store.add(input("Beta", "second body", { type: "md" }));
  assert.deepEqual((await store.listMeta()).map((m) => m.name), ["Alpha", "Beta"]);
  assert.equal((await store.get(a.id)).content, "first body");
  assert.deepEqual((await store.search({ query: "second" })).map((m) => m.name), ["Beta"]);
  assert.deepEqual((await store.search({ tag: "x" })).map((m) => m.name), ["Alpha"]);
});

test("concurrent writes all persist", async () => {
  const { store } = await fresh();
  await Promise.all(["a", "b", "c", "d"].map((n) => store.add(input(n))));
  assert.equal((await store.listMeta()).length, 4);
});

test("wipeCache removes snippets and sync records but keeps tokens and the account", async () => {
  const { area, store, wipeCache } = await fresh();
  await store.add(input("Alpha"));
  await area.set({ sync: { synced: {} }, synced: { old: 1 }, dropboxAuth: { refresh: "r" }, account: { id: "a", name: "A" } });
  await wipeCache();
  assert.deepEqual(Object.keys(await area.get(null)).sort(), ["account", "dropboxAuth"]);
  assert.deepEqual(await store.listMeta(), []);
});

test("clearAll empties the area", async () => {
  const { area, store, clearAll } = await fresh();
  await store.add(input("Alpha"));
  await area.set({ dropboxAuth: { refresh: "r" } });
  await clearAll();
  assert.deepEqual(await area.get(null), {});
});

test("area.keys lists the keys without reading values", async () => {
  const { area } = await fresh();
  await area.set({ a: 1, b: 2 });
  assert.deepEqual((await area.keys()).sort(), ["a", "b"]);
});
