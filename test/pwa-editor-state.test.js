import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../extension/lib/store.js";
import { memArea } from "./helpers/mem-area.js";
import { createEditor } from "../pwa/js/editor-state.js";

let clock;
const mkStore = () => { clock = 1000; return createStore(memArea(), { now: () => (clock += 10) }); };
const t = (k) => k;
const meta = (sn) => ({ id: sn.id, modified: sn.modified });

test("new snippet: mode new, save stores it and switches to view", async () => {
  const store = mkStore();
  const ed = createEditor({ store, t });
  assert.equal(ed.mode, "new");
  assert.deepEqual(ed.types, ["text", "html", "md", "rich"]);
  assert.equal(ed.saveDisabled(), true);
  ed.setName("  Hello ");
  ed.setContent("body");
  ed.setTags(["a"]);
  assert.equal(ed.saveDisabled(), false);
  const r = await ed.save();
  assert.equal(r.ok, true);
  assert.equal(r.snippet.name, "Hello");
  assert.equal(ed.mode, "view");
  assert.equal(ed.dirty(), false);
  assert.equal((await store.listMeta()).length, 1);
});

test("duplicate name differing only in case: DUPLICATE_NAME, store unchanged, form kept", async () => {
  const store = mkStore();
  await store.add({ name: "Greeting", content: "x", tags: [], type: "text" });
  const ed = createEditor({ store, t });
  ed.setName("GREETING");
  ed.setContent("other");
  const r = await ed.save();
  assert.deepEqual(r, { ok: false, code: "DUPLICATE_NAME" });
  assert.equal((await store.listMeta()).length, 1);
  assert.deepEqual([ed.form.name, ed.form.content, ed.mode], ["GREETING", "other", "new"]);
});

test("empty content: CONTENT_REQUIRED; empty name: NAME_REQUIRED; nothing written", async () => {
  const store = mkStore();
  const ed = createEditor({ store, t });
  ed.setName("n");
  assert.deepEqual(await ed.save(), { ok: false, code: "CONTENT_REQUIRED" });
  ed.setName("  ");
  ed.setContent("c");
  assert.deepEqual(await ed.save(), { ok: false, code: "NAME_REQUIRED" });
  assert.equal((await store.listMeta()).length, 0);
});

test("existing snippet opens in view; startEdit edits; Save only when changed; update keeps the id", async () => {
  const store = mkStore();
  const sn = await store.add({ name: "A", content: "one", tags: ["x"], type: "text" });
  const ed = createEditor({ store, t, snippet: await store.get(sn.id) });
  assert.equal(ed.mode, "view");
  assert.equal(ed.canEdit, true);
  assert.equal(ed.startEdit(), true);
  assert.equal(ed.mode, "edit");
  assert.equal(ed.saveDisabled(), true);
  ed.setContent("two");
  assert.equal(ed.saveDisabled(), false);
  const r = await ed.save();
  assert.equal(r.ok, true);
  assert.equal(r.snippet.id, sn.id);
  assert.equal((await store.get(sn.id)).content, "two");
  assert.equal(ed.mode, "view");
});

test("renaming to its own name in another case is allowed", async () => {
  const store = mkStore();
  const sn = await store.add({ name: "abc", content: "c", tags: [], type: "text" });
  const ed = createEditor({ store, t, snippet: await store.get(sn.id) });
  ed.startEdit();
  ed.setName("ABC");
  assert.equal((await ed.save()).ok, true);
});

test("type switch: text to md keeps content, no notice; md to html renders once and gives the notice", () => {
  const store = mkStore();
  const ed = createEditor({ store, t });
  ed.setContent("# Title");
  assert.deepEqual(ed.setType("md"), { notice: null });
  assert.equal(ed.form.content, "# Title");
  const r = ed.setType("html");
  assert.equal(r.notice, "noticeMdToHtml");
  assert.match(ed.form.content, /<h1[^>]*>Title<\/h1>/);
  assert.equal(ed.form.type, "html");
  assert.deepEqual(ed.setType("html"), { notice: null }); // same type: nothing converted
});

test("a type outside the picker is ignored", () => {
  const ed = createEditor({ store: mkStore(), t });
  ed.setContent("x");
  assert.deepEqual(ed.setType("bogus"), { notice: null });
  assert.equal(ed.form.type, "text");
});

test("rich snippets can be edited", async () => {
  const store = mkStore();
  const sn = await store.add({ name: "R", content: "<p>hi</p>", tags: [], type: "rich" });
  const ed = createEditor({ store, t, snippet: await store.get(sn.id) });
  assert.equal(ed.canEdit, true);
  assert.equal(ed.startEdit(), true);
  assert.equal(ed.mode, "edit");
});

test("the type picker offers text, html, md and rich", () => {
  assert.deepEqual(createEditor({ store: mkStore(), t }).types, ["text", "html", "md", "rich"]);
});

test("type switches to and from rich use the extension's conversion and notices", () => {
  const ed = createEditor({ store: mkStore(), t });
  ed.setContent("line one\nline two");
  assert.equal(ed.setType("rich").notice, "noticeToRich");
  assert.equal(ed.form.content, "<p>line one</p><p>line two</p>");
  assert.equal(ed.setType("html").notice, "noticeRichToHtml");
  assert.equal(ed.form.content, "<p>line one</p><p>line two</p>");
  ed.setType("rich");
  assert.equal(ed.setType("text").notice, "noticeFromRich");
  assert.equal(ed.form.content, "line one\n\nline two"); // blocks are separated by a blank line (see the design's follow-up note)
});

test("markdown with markup rich cannot hold gives the lossy notice", () => {
  const ed = createEditor({ store: mkStore(), t });
  ed.setContent('<div class="x">hi</div>');
  ed.setType("md");
  assert.equal(ed.setType("rich").notice, "noticeToRichLossy");
  assert.equal(ed.form.content, "<p>hi</p>");
});

test("an untouched rich snippet is not dirty and a rename keeps its stored bytes exactly", async () => {
  const store = mkStore();
  const sn = await store.add({ name: "R", content: "<P>a</P>", tags: [], type: "rich" }); // not sanitizer output on purpose
  const ed = createEditor({ store, t, snippet: await store.get(sn.id) });
  ed.startEdit();
  assert.equal(ed.dirty(), false);
  assert.equal(ed.saveDisabled(), true);
  ed.setName("R2");
  assert.equal((await ed.save()).ok, true);
  assert.equal((await store.get(sn.id)).content, "<P>a</P>");
  ed.startEdit();
  ed.setContent("<p>b</p>");
  assert.equal(ed.dirty(), true);
});

test("a rich snippet with emptied content cannot be saved", async () => {
  const store = mkStore();
  const sn = await store.add({ name: "R", content: "<p>a</p>", tags: [], type: "rich" });
  const ed = createEditor({ store, t, snippet: await store.get(sn.id) });
  ed.startEdit();
  ed.setContent("");
  assert.deepEqual(await ed.save(), { ok: false, code: "CONTENT_REQUIRED" });
});

test("cancel: closed when clean, needs-confirm when dirty; view mode closes", async () => {
  const store = mkStore();
  const sn = await store.add({ name: "A", content: "one", tags: [], type: "text" });
  const ed = createEditor({ store, t, snippet: await store.get(sn.id) });
  assert.equal(ed.cancel(), "closed");
  ed.startEdit();
  assert.equal(ed.cancel(), "closed");
  ed.setContent("changed");
  assert.equal(ed.dirty(), true);
  assert.equal(ed.cancel(), "needs-confirm");
  const fresh = createEditor({ store, t });
  assert.equal(fresh.cancel(), "closed");
  fresh.setTags(["only-a-tag"]); // tags alone on an empty new snippet are not a change
  assert.equal(fresh.cancel(), "closed");
  fresh.setName("n");
  assert.equal(fresh.cancel(), "needs-confirm");
});

test("externalChange: none, refresh (clean), notice-changed (dirty), notice-deleted", async () => {
  const store = mkStore();
  const sn = await store.add({ name: "A", content: "one", tags: [], type: "text" });
  const loaded = await store.get(sn.id);
  const ed = createEditor({ store, t, snippet: loaded });
  assert.equal(ed.externalChange(meta(loaded)), "none");
  assert.equal(ed.externalChange({ ...meta(loaded), modified: loaded.modified + 5 }), "refresh");
  ed.startEdit();
  ed.setContent("mine");
  assert.equal(ed.externalChange({ ...meta(loaded), modified: loaded.modified + 5 }), "notice-changed");
  assert.equal(createEditor({ store, t }).externalChange(undefined), "none"); // a new snippet has nothing to lose
  assert.equal(ed.externalChange(undefined), "notice-deleted");
});

test("deleted elsewhere while open: Save is enabled and re-creates it with the same id", async () => {
  const store = mkStore();
  const sn = await store.add({ name: "A", content: "one", tags: ["x"], type: "md" });
  const ed = createEditor({ store, t, snippet: await store.get(sn.id) });
  ed.startEdit();
  await store.remove(sn.id);
  assert.equal(ed.saveDisabled(), true);
  assert.equal(ed.externalChange(undefined), "notice-deleted");
  assert.equal(ed.saveDisabled(), false); // nothing changed, but the snippet is gone
  const r = await ed.save();
  assert.equal(r.ok, true);
  assert.equal(r.snippet.id, sn.id);
  const back = await store.get(sn.id);
  assert.deepEqual([back.name, back.content, back.tags, back.type], ["A", "one", ["x"], "md"]);
  assert.ok(back.modified > sn.modified);
  assert.equal(back.created, sn.created);
  assert.equal(ed.saveDisabled(), true);
});

test("re-creating a deleted snippet applies the name and content rules", async () => {
  const store = mkStore();
  const sn = await store.add({ name: "A", content: "one", tags: [], type: "text" });
  const ed = createEditor({ store, t, snippet: await store.get(sn.id) });
  ed.startEdit();
  await store.remove(sn.id);
  await store.add({ name: "a", content: "taken", tags: [], type: "text" }); // another snippet now holds the name
  ed.externalChange(undefined);
  assert.deepEqual(await ed.save(), { ok: false, code: "DUPLICATE_NAME" });
  ed.setName("B");
  ed.setContent("");
  assert.deepEqual(await ed.save(), { ok: false, code: "CONTENT_REQUIRED" });
  ed.setContent("c");
  ed.setName(" ");
  assert.deepEqual(await ed.save(), { ok: false, code: "NAME_REQUIRED" });
  assert.equal((await store.listMeta()).length, 1);
});

test("saving an edit of a snippet that vanished before the notice arrived reports NOT_FOUND", async () => {
  const store = mkStore();
  const sn = await store.add({ name: "A", content: "one", tags: [], type: "text" });
  const ed = createEditor({ store, t, snippet: await store.get(sn.id) });
  ed.startEdit();
  ed.setContent("two");
  await store.remove(sn.id);
  assert.deepEqual(await ed.save(), { ok: false, code: "NOT_FOUND" });
});

test("remove deletes the open snippet", async () => {
  const store = mkStore();
  const sn = await store.add({ name: "A", content: "one", tags: [], type: "text" });
  const ed = createEditor({ store, t, snippet: await store.get(sn.id) });
  await ed.remove();
  assert.equal(await store.get(sn.id), undefined);
});

test("remove(del) hands deleting to the attachments API instead of the store, and attachments() reads the store", async () => {
  const store = mkStore();
  const sn = await store.add({ name: "a", content: "x", type: "text", tags: [] });
  const ed = createEditor({ store, t, snippet: await store.get(sn.id) });
  assert.deepEqual(await ed.attachments(), []);
  const seen = [];
  await ed.remove(async (id) => { seen.push(id); });
  assert.deepEqual(seen, [sn.id]);
  assert.ok(await store.get(sn.id), "the store was left to the API");
  await ed.remove();
  assert.ok(!(await store.get(sn.id)));
});
