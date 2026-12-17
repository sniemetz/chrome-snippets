import { test } from "node:test";
import assert from "node:assert/strict";
import { copySnippet, hasFormatting } from "../pwa/js/copy.js";

function fakeClip({ failWrite = false, failText = false } = {}) {
  const log = { items: null, text: null };
  const clipboard = {
    write: async (items) => { if (failWrite) throw new Error("denied"); log.items = items; },
    writeText: async (t) => { if (failText) throw new Error("denied"); log.text = t; },
  };
  class Item { constructor(map) { this.map = map; } }
  return { log, deps: { clipboard, Item } };
}
const blobs = async (log) => Object.fromEntries(await Promise.all(Object.entries(log.items[0].map).map(async ([k, b]) => [k, await b.text()])));

test("text snippet: Copy writes plain text only", async () => {
  const { log, deps } = fakeClip();
  assert.equal(await copySnippet({ type: "text", content: "hello" }, "copy", deps), "plain");
  assert.equal(log.text, "hello");
  assert.equal(log.items, null);
});

test("rich snippet: Copy writes sanitized HTML plus flattened text; Copy as text writes the flattened text only", async () => {
  const content = '<p>Hi <b>there</b></p><p>second <a href="https://example.com">link</a></p><img src=x onerror=alert(1)>';
  const a = fakeClip();
  assert.equal(await copySnippet({ type: "rich", content }, "copy", a.deps), "html");
  const m = await blobs(a.log);
  assert.match(m["text/html"], /<b>there<\/b>/);
  assert.doesNotMatch(m["text/html"], /onerror|<img/);
  assert.match(m["text/plain"], /Hi there/);
  assert.match(m["text/plain"], /second link \(https:\/\/example\.com\)/);
  const b = fakeClip();
  assert.equal(await copySnippet({ type: "rich", content }, "text", b.deps), "plain");
  assert.doesNotMatch(b.log.text, /<|>/ );
  assert.equal(b.log.items, null);
});

test("html snippet: Copy puts the code as text/html and text/plain; Copy as text puts the code as plain text", async () => {
  const content = "<h1>T</h1>";
  const a = fakeClip();
  assert.equal(await copySnippet({ type: "html", content }, "copy", a.deps), "html");
  assert.deepEqual(await blobs(a.log), { "text/html": content, "text/plain": content });
  const b = fakeClip();
  await copySnippet({ type: "html", content }, "text", b.deps);
  assert.equal(b.log.text, content);
});

test("md snippet: Copy renders HTML and keeps the source as plain text", async () => {
  const content = "# Title\n\n**bold**";
  const a = fakeClip();
  assert.equal(await copySnippet({ type: "md", content }, "copy", a.deps), "html");
  const m = await blobs(a.log);
  assert.match(m["text/html"], /<h1>Title<\/h1>/);
  assert.match(m["text/html"], /<strong>bold<\/strong>/);
  assert.equal(m["text/plain"], content);
  const b = fakeClip();
  await copySnippet({ type: "md", content }, "text", b.deps);
  assert.equal(b.log.text, content);
});

test("without ClipboardItem or when the HTML write is blocked, Copy falls back to plain text", async () => {
  const a = fakeClip();
  assert.equal(await copySnippet({ type: "md", content: "x" }, "copy", { clipboard: a.deps.clipboard, Item: undefined }), "plain");
  assert.equal(a.log.text, "x");
  const b = fakeClip({ failWrite: true });
  assert.equal(await copySnippet({ type: "md", content: "y" }, "copy", b.deps), "plain");
  assert.equal(b.log.text, "y");
});

test("when every clipboard write fails the result is failed", async () => {
  const a = fakeClip({ failWrite: true, failText: true });
  assert.equal(await copySnippet({ type: "md", content: "x" }, "copy", a.deps), "failed");
  assert.equal(await copySnippet({ type: "text", content: "x" }, "copy", a.deps), "failed");
  assert.equal(await copySnippet({ type: "text", content: "x" }, "text", a.deps), "failed");
});

test("hasFormatting: only html, rich and md snippets have a formatted version beside the plain one", () => {
  assert.equal(hasFormatting("text"), false);
  assert.equal(hasFormatting(undefined), false);
  assert.equal(hasFormatting("unknown"), false);
  for (const type of ["html", "rich", "md"]) assert.equal(hasFormatting(type), true, type);
});
