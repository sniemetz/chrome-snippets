import { test } from "node:test";
import assert from "node:assert/strict";
import { itemsFromMeta, detailText } from "../pwa/js/view.js";

const mk = (id, name, content, tags = [], type = "text") => ({ id, name, content, tags, type, created: 1, modified: 1 });
const meta = (id, name, preview, tags = [], type = "text") => ({ id, name, preview, tags, type, created: 1, modified: 1 });

test("itemsFromMeta keeps id, name, preview, tags and type and the order it is given", () => {
  const items = itemsFromMeta([meta("2", "alpha", "second", ["home"]), meta("3", "Charlie", "Rich text here more", ["work"], "rich")]);
  assert.deepEqual(items, [
    { id: "2", name: "alpha", preview: "second", tags: ["home"], type: "text" },
    { id: "3", name: "Charlie", preview: "Rich text here more", tags: ["work"], type: "rich" },
  ]);
});
test("itemsFromMeta leaves out the other meta fields and copes with no snippets", () => {
  assert.deepEqual(Object.keys(itemsFromMeta([meta("1", "n", "p")])[0]).sort(), ["id", "name", "preview", "tags", "type"]);
  assert.deepEqual(itemsFromMeta([]), []);
});

test("detailText: rich snippets show readable text, every other type shows the stored source", () => {
  assert.equal(detailText(mk("1", "n", "<p>Hello <b>world</b></p><p>second para</p><ul><li>a</li><li>b</li></ul>", [], "rich")), "Hello world\n\nsecond para\n\n- a\n- b");
  assert.equal(detailText(mk("2", "n", "<b>x</b>", [], "html")), "<b>x</b>");
  assert.equal(detailText(mk("3", "n", "# T\n**b**", [], "md")), "# T\n**b**");
  assert.equal(detailText(mk("4", "n", "plain <b>", [], "text")), "plain <b>");
});
