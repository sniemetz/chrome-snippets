// Hostile stored rich content (import file, Dropbox/folder file, hand-edited JSON): stored verbatim, sanitized at every use.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSnippetFile } from "../extension/lib/snippet-file.js";
import { exportJson, parseFile } from "../extension/lib/importExport.js";
import { handleMessage } from "../extension/lib/messages.js";
import { flavours } from "../extension/lib/flavours.js";

const HOSTILE = "<img src=x onerror=alert(1)><script>1</script><p>ok</p>";
const ID = "11111111-2222-3333-4444-555555555555";
const BAD = /script|onerror|<img|javascript:/i;

test("a synced snippet file keeps hostile rich content byte-identical", () => {
  const file = JSON.stringify({ version: 1, id: ID, name: "n", content: HOSTILE, tags: [], type: "rich", created: 1, modified: 2 });
  assert.equal(parseSnippetFile(file).content, HOSTILE);
});
test("an import file keeps hostile rich content byte-identical", () => {
  const x = [{ id: ID, name: "n", content: HOSTILE, tags: [], type: "rich", created: 1, modified: 2 }];
  assert.equal(parseFile(exportJson(x)).snippets[0].content, HOSTILE);
});
// The stored source travels as `content` for "Copy as code" (inserted as text only, never rendered); the formatted flavours are clean.
test("snippet-content for hostile rich content: html and plain are clean, content is the stored source", async () => {
  const store = { get: async (id) => ({ id, content: HOSTILE, type: "rich" }) };
  const res = await handleMessage(store, { type: "snippet-content", id: "1" });
  assert.deepEqual(res, { content: HOSTILE, type: "rich", html: "<p>ok</p>", plain: "ok" });
});
test("flavours of hostile rich content carry no active markup", () => {
  const f = flavours("rich", HOSTILE);
  assert.doesNotMatch(f.html, BAD);
  assert.doesNotMatch(f.plain, BAD);
});
