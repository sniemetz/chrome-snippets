import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSnippetFile, FolderReadError } from "../extension/lib/snippet-file.js";

const ID = "11111111-2222-3333-4444-555555555555";
const sn = (id = ID, o = {}) => ({ id, name: "n", content: "c", tags: ["t"], type: "text", created: 1, modified: 2, ...o });
const body = (o = {}) => JSON.stringify({ version: 1, ...sn(), ...o });

test("parseSnippetFile rejects bad input", () => {
  assert.throws(() => parseSnippetFile("not json"), FolderReadError);
  assert.throws(() => parseSnippetFile(body({ version: 2 })), FolderReadError);
  assert.throws(() => parseSnippetFile(JSON.stringify({ version: 1, id: ID, content: "c", tags: [], created: 1, modified: 2 })), FolderReadError);
  assert.throws(() => parseSnippetFile(body({ tags: "a" })), FolderReadError);
  assert.throws(() => parseSnippetFile(body({ name: "   " })), FolderReadError);
  assert.deepEqual(parseSnippetFile(body()), { ...sn(), attachments: [] });
});

test("parseSnippetFile cleans commas out of tags (sync read path)", () => {
  assert.deepEqual(parseSnippetFile(body({ tags: ["a,b", " c "] })).tags, ["a b", "c"]);
});

test("parseSnippetFile returns type; missing or bogus is text", () => {
  assert.equal(parseSnippetFile(body({ type: "html" })).type, "html");
  assert.equal(parseSnippetFile(body({ type: "markdown" })).type, "text");
  const { type, ...noType } = sn();
  assert.equal(parseSnippetFile(JSON.stringify({ version: 1, ...noType })).type, "text");
});

test("parseSnippetFile keeps type rich", () => {
  assert.equal(parseSnippetFile(body({ type: "rich" })).type, "rich");
});

test("parseSnippetFile keeps type md", () => {
  assert.equal(parseSnippetFile(body({ type: "md" })).type, "md");
});

test("parseSnippetFile returns valid attachments, [] when missing, drops hostile entries", () => {
  const a = { name: "a.pdf", id: "id:1", size: 5 };
  assert.deepEqual(parseSnippetFile(body({ attachments: [a] })).attachments, [a]);
  assert.deepEqual(parseSnippetFile(body()).attachments, []);
  assert.deepEqual(parseSnippetFile(body({ attachments: [a, { name: "../x", id: "i", size: 1 }, "x"] })).attachments, [a]);
  assert.deepEqual(parseSnippetFile(body({ attachments: "x" })).attachments, []);
});
