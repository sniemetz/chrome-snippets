import { test } from "node:test";
import assert from "node:assert/strict";
import { listItems, detailText } from "../pwa/js/view.js";

const mk = (id, name, content, tags = [], type = "text") => ({ id, name, content, tags, type, created: 1, modified: 1 });
const lib = [
  mk("1", "Bravo", "alpha beta", ["work"]),
  mk("2", "alpha", "second", ["home"]),
  mk("3", "Charlie", "<p>Rich <b>text</b> here</p><p>more</p>", ["work"], "rich"),
];
const ids = (l) => l.map((i) => i.id);

test("empty query lists everything sorted by name, case-insensitively", () => {
  assert.deepEqual(ids(listItems(lib, {})), ["2", "1", "3"]);
});
test("a one-character query matches names and tags only, not content", () => {
  assert.deepEqual(ids(listItems(lib, { query: "b" })), ["1"]); // "Bravo"; the "b" in "alpha beta" (id 2 has none) is not scanned
});
test("a two-character query also matches content", () => {
  assert.deepEqual(ids(listItems(lib, { query: "be" })), ["1"]);
  assert.deepEqual(ids(listItems(lib, { query: "second" })), ["2"]);
});
test("tag filter", () => {
  assert.deepEqual(ids(listItems(lib, { tag: "work" })), ["1", "3"]);
  assert.deepEqual(ids(listItems(lib, { tag: "WORK", query: "rich" })), ["3"]);
});
test("items carry id, name, preview, tags and type; a rich preview is text, not markup", () => {
  const item = listItems(lib, {}).find((i) => i.id === "3");
  assert.deepEqual(Object.keys(item).sort(), ["id", "name", "preview", "tags", "type"]);
  assert.equal(item.preview, "Rich text here more");
  assert.equal(item.type, "rich");
});

test("detailText: rich snippets show readable text, every other type shows the stored source", () => {
  assert.equal(detailText(mk("1", "n", "<p>Hello <b>world</b></p><p>second para</p><ul><li>a</li><li>b</li></ul>", [], "rich")), "Hello world\n\nsecond para\n\n- a\n- b");
  assert.equal(detailText(mk("2", "n", "<b>x</b>", [], "html")), "<b>x</b>");
  assert.equal(detailText(mk("3", "n", "# T\n**b**", [], "md")), "# T\n**b**");
  assert.equal(detailText(mk("4", "n", "plain <b>", [], "text")), "plain <b>");
});
