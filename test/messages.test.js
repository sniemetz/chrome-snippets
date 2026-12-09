import { test } from "node:test";
import assert from "node:assert/strict";
import { handleMessage } from "../extension/lib/messages.js";

const fakeStore = () => {
  const calls = [];
  return {
    calls,
    search: async (q) => { calls.push(["search", q]); return [{ id: "1", name: "a", tags: [], preview: "p", created: 1, modified: 2 }]; },
    get: async (id) => { calls.push(["get", id]); return id === "1" ? { id, content: "BODY" } : id === "2" ? { id, content: "<b>x</b>", type: "html" } : id === "3" ? { id, content: "<script>1</script><p>A</p>", type: "rich" } : id === "4" ? { id, content: "# T", type: "md" } : undefined; },
  };
};

test("snippet-search returns metas only", async () => {
  const s = fakeStore();
  const r = await handleMessage(s, { type: "snippet-search", query: "q" });
  assert.deepEqual(s.calls, [["search", { query: "q" }]]);
  assert.deepEqual(Object.keys(r), ["metas"]);
  assert.equal(r.metas[0].content, undefined);
});
test("snippet-search coerces a non-string query to empty", async () => {
  const s = fakeStore();
  await handleMessage(s, { type: "snippet-search", query: { evil: 1 } });
  assert.deepEqual(s.calls, [["search", { query: "" }]]);
});
test("snippet-content returns the content of one id", async () => {
  const s = fakeStore();
  assert.deepEqual(await handleMessage(s, { type: "snippet-content", id: "1" }), { content: "BODY", type: "text" });
  assert.deepEqual(s.calls, [["get", "1"]]);
});
test("snippet-content for an unknown id returns no content", async () => {
  assert.deepEqual(await handleMessage(fakeStore(), { type: "snippet-content", id: "x" }), { content: null, type: "text" });
});
test("unknown or malformed messages return undefined", async () => {
  assert.equal(await handleMessage(fakeStore(), { type: "nope" }), undefined);
  assert.equal(await handleMessage(fakeStore(), null), undefined);
  assert.equal(await handleMessage(fakeStore(), { type: "snippet-content", id: 5 }), undefined);
});
test("snippet-content returns the type of an html snippet; unknown id gives null content and text", async () => {
  const s = fakeStore();
  assert.deepEqual(await handleMessage(s, { type: "snippet-content", id: "2" }), { content: "<b>x</b>", type: "html" });
  assert.deepEqual(await handleMessage(s, { type: "snippet-content", id: "9" }), { content: null, type: "text" });
});

test("snippet-content for a rich snippet returns the stored HTML as content, sanitized html and derived plain", async () => {
  assert.deepEqual(await handleMessage(fakeStore(), { type: "snippet-content", id: "3" }), { content: "<script>1</script><p>A</p>", type: "rich", html: "<p>A</p>", plain: "A" });
});

test("snippet-content for a md snippet returns the source as content and plain, and the rendered html", async () => {
  assert.deepEqual(await handleMessage(fakeStore(), { type: "snippet-content", id: "4" }), { content: "# T", type: "md", html: "<h1>T</h1>", plain: "# T" });
});
