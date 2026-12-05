import { test } from "node:test";
import assert from "node:assert/strict";
import { copyHtml, copyRaw } from "../extension/lib/clipboard.js";

class Item {
  constructor(data) { this.data = data; }
}
const fake = ({ writeFails = false, textFails = false } = {}) => {
  const c = { writes: [], texts: [] };
  c.write = async (items) => { if (writeFails) throw new DOMException("no", "NotAllowedError"); c.writes.push(items); };
  c.writeText = async (t) => { if (textFails) throw new Error("no"); c.texts.push(t); };
  return c;
};
const blobText = (b) => b.text();

test("copyHtml writes text/html and text/plain, both with the content", async () => {
  const c = fake();
  assert.equal(await copyHtml("<b>x</b>", { clipboard: c, Item }), "html");
  assert.equal(c.writes.length, 1);
  const data = c.writes[0][0].data;
  assert.deepEqual(Object.keys(data).sort(), ["text/html", "text/plain"]);
  assert.equal(await blobText(data["text/html"]), "<b>x</b>");
  assert.equal(await blobText(data["text/plain"]), "<b>x</b>");
});
test("copyHtml without ClipboardItem falls back to plain text", async () => {
  const c = fake();
  assert.equal(await copyHtml("<b>x</b>", { clipboard: c, Item: undefined }), "plain");
  assert.deepEqual(c.texts, ["<b>x</b>"]);
});
test("copyHtml falls back to plain when write is refused", async () => {
  const c = fake({ writeFails: true });
  assert.equal(await copyHtml("<b>x</b>", { clipboard: c, Item }), "plain");
  assert.deepEqual(c.texts, ["<b>x</b>"]);
});
test("copyHtml reports failed when nothing can be written", async () => {
  assert.equal(await copyHtml("x", { clipboard: fake({ writeFails: true, textFails: true }), Item }), "failed");
});
test("copyRaw uses writeText only", async () => {
  const c = fake();
  assert.equal(await copyRaw("x", { clipboard: c }), true);
  assert.deepEqual(c.texts, ["x"]);
  assert.equal(c.writes.length, 0);
  assert.equal(await copyRaw("x", { clipboard: fake({ textFails: true }) }), false);
});

test("copyHtml writes opts.plain as text/plain and falls back to it", async () => {
  const c = fake();
  assert.equal(await copyHtml("<p>A</p>", { plain: "A", clipboard: c, Item }), "html");
  const data = c.writes[0][0].data;
  assert.equal(await blobText(data["text/html"]), "<p>A</p>");
  assert.equal(await blobText(data["text/plain"]), "A");
  const d = fake({ writeFails: true });
  assert.equal(await copyHtml("<p>A</p>", { plain: "A", clipboard: d, Item }), "plain");
  assert.deepEqual(d.texts, ["A"]);
});
