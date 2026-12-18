import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../extension/lib/store.js";
import { memArea } from "./helpers/mem-area.js";
import { tagRows } from "../pwa/js/tags-model.js";

let clock;
const mk = () => { clock = 1000; return createStore(memArea(), { now: () => (clock += 10) }); };
const add = (store, name, tags) => store.add({ name, content: "c", tags, type: "text" });

test("tagRows counts snippets per tag, sorted case-insensitively", async () => {
  const store = mk();
  await add(store, "1", ["work", "Home"]);
  await add(store, "2", ["work"]);
  await add(store, "3", []);
  assert.deepEqual(tagRows(await store.listMeta()), [{ tag: "Home", count: 1 }, { tag: "work", count: 2 }]);
  assert.deepEqual(tagRows([]), []);
});

test("rename stamps the touched snippets as modified and leaves the others", async () => {
  const store = mk();
  const a = await add(store, "a", ["old"]);
  const b = await add(store, "b", ["other"]);
  assert.equal(await store.renameTag("old", "new"), 1);
  const metas = await store.listMeta();
  const ma = metas.find((m) => m.id === a.id);
  const mb = metas.find((m) => m.id === b.id);
  assert.deepEqual(ma.tags, ["new"]);
  assert.ok(ma.modified > a.modified);
  assert.equal(mb.modified, b.modified);
});

test("renaming Work into work merges into one tag", async () => {
  const store = mk();
  await add(store, "a", ["Work"]);
  await add(store, "b", ["work"]);
  await add(store, "c", ["Work", "x"]);
  await store.renameTag("Work", "work");
  assert.deepEqual(tagRows(await store.listMeta()), [{ tag: "work", count: 3 }, { tag: "x", count: 1 }]);
});

test("renaming to an empty name is rejected and changes nothing", async () => {
  const store = mk();
  await add(store, "a", ["t"]);
  await assert.rejects(store.renameTag("t", "  "), (e) => e.code === "TAG_REQUIRED");
  assert.deepEqual(tagRows(await store.listMeta()), [{ tag: "t", count: 1 }]);
});

test("delete removes the tag from every snippet and stamps them", async () => {
  const store = mk();
  const a = await add(store, "a", ["t", "keep"]);
  await add(store, "b", ["T"]);
  assert.equal(await store.deleteTag("t"), 2);
  const metas = await store.listMeta();
  assert.deepEqual(tagRows(metas), [{ tag: "keep", count: 1 }]);
  assert.ok(metas.find((m) => m.id === a.id).modified > a.modified);
});
