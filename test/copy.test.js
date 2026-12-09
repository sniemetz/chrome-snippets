import { test } from "node:test";
import assert from "node:assert/strict";
import { copyWithFeedback, copyTextWithFeedback, copyHtmlWithFeedback, cancelFlash } from "../extension/popup/copy.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const label = (text) => ({ textContent: text, dataset: {} });
import { makeT } from "./helpers/i18n.js";
const T = { flashMs: 30, closeDelayMs: 10, t: makeT("en") };

class FakeItem { constructor(data) { this.data = data; } }
function env({ writeFails = false, htmlFails = false, noItem = false } = {}) {
  const log = [];
  const items = [];
  const saved = {};
  const fakes = {
    navigator: { clipboard: {
      writeText: async (t) => { log.push(["write", t]); if (writeFails) throw new Error("denied"); },
      write: async (its) => { if (htmlFails) throw new Error("blocked"); items.push(its[0].data); log.push(["writeItems", Object.keys(its[0].data).sort().join(",")]); },
    } },
    ...(noItem ? {} : { ClipboardItem: FakeItem }),
    window: { close: () => log.push(["close"]) },
  };
  for (const [k, v] of Object.entries(fakes)) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  }
  const restore = () => { for (const k of Object.keys(fakes)) if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; };
  return { log, items, restore };
}

test("copies the snippet content, shows Copied! then restores the name", async () => {
  const e = env();
  try {
    const el = label("My name");
    await copyWithFeedback({ get: async () => ({ content: "BODY" }) }, "1", el, T);
    assert.deepEqual(e.log, [["write", "BODY"]]);
    assert.equal(el.textContent, "Copied!");
    await wait(60);
    assert.equal(el.textContent, "My name");
  } finally { e.restore(); }
});
test("a snippet that no longer exists: no write, Copy failed, no Copied!", async () => {
  const e = env();
  try {
    const el = label("Gone");
    await copyWithFeedback({ get: async () => undefined }, "1", el, T);
    assert.deepEqual(e.log, []);
    assert.equal(el.textContent, "Copy failed");
    await wait(60);
    assert.equal(el.textContent, "Gone");
  } finally { e.restore(); }
});
test("a store error shows Copy failed and does not throw", async () => {
  const e = env();
  try {
    const el = label("X");
    await copyWithFeedback({ get: async () => { throw new Error("boom"); } }, "1", el, T);
    assert.equal(el.textContent, "Copy failed");
  } finally { e.restore(); }
});
test("a clipboard failure shows Copy failed and never closes", async () => {
  const e = env({ writeFails: true });
  try {
    const el = label("X");
    await copyTextWithFeedback("t", el, { ...T, closeAfter: true });
    assert.equal(el.textContent, "Copy failed");
    await wait(40);
    assert.ok(!e.log.some((x) => x[0] === "close"));
  } finally { e.restore(); }
});
test("closeAfter closes only after the clipboard write finished", async () => {
  const e = env();
  try {
    await copyTextWithFeedback("t", label("X"), { ...T, closeAfter: true });
    await wait(40);
    assert.deepEqual(e.log.map((x) => x[0]), ["write", "close"]);
  } finally { e.restore(); }
});
test("a second click while Copied! is showing does not make it permanent", async () => {
  const e = env();
  try {
    const el = label("Name");
    await copyTextWithFeedback("t", el, T);
    await copyTextWithFeedback("t", el, T);
    await wait(70);
    assert.equal(el.textContent, "Name");
  } finally { e.restore(); }
});

test("an html snippet copies both flavours by default and shows Copied!", async () => {
  const e = env();
  try {
    const el = label("Copy HTML");
    await copyWithFeedback({ get: async () => ({ content: "<b>x</b>", type: "html" }) }, "1", el, T);
    assert.deepEqual(e.log, [["writeItems", "text/html,text/plain"]]);
    assert.equal(el.textContent, "Copied!");
  } finally { e.restore(); }
});
test("flavour code copies plain text only, even for an html snippet", async () => {
  const e = env();
  try {
    const el = label("Copy as code");
    await copyWithFeedback({ get: async () => ({ content: "<b>x</b>", type: "html" }) }, "1", el, { ...T, flavour: "code" });
    assert.deepEqual(e.log, [["write", "<b>x</b>"]]);
  } finally { e.restore(); }
});
test("a text snippet still copies plain text only", async () => {
  const e = env();
  try {
    await copyWithFeedback({ get: async () => ({ content: "t", type: "text" }) }, "1", label("X"), T);
    assert.deepEqual(e.log, [["write", "t"]]);
  } finally { e.restore(); }
});
test("html copy blocked: plain text is copied and the label says so", async () => {
  const e = env({ htmlFails: true });
  try {
    const el = label("Copy HTML");
    await copyWithFeedback({ get: async () => ({ content: "<b>x</b>", type: "html" }) }, "1", el, T);
    assert.deepEqual(e.log, [["write", "<b>x</b>"]]);
    assert.equal(el.textContent, "Copied as text");
  } finally { e.restore(); }
});
test("html copy with everything failing shows Copy failed", async () => {
  const e = env({ htmlFails: true, writeFails: true });
  try {
    const el = label("Copy HTML");
    await copyHtmlWithFeedback("<b>x</b>", el, T);
    assert.equal(el.textContent, "Copy failed");
  } finally { e.restore(); }
});

test("cancelFlash restores the label at once and the old timer no longer overwrites it", async () => {
  const e = env();
  try {
    const el = label("Copy content");
    await copyTextWithFeedback("t", el, T);
    assert.equal(el.textContent, "Copied!");
    cancelFlash(el);
    assert.equal(el.textContent, "Copy content");
    el.textContent = "Copy HTML"; // the editor sets the new label
    await wait(60);
    assert.equal(el.textContent, "Copy HTML");
  } finally { e.restore(); }
});

test("copyWithFeedback on a rich snippet writes sanitized html and derived plain; code writes the stored HTML as plain only", async () => {
  const e = env();
  try {
    const store = { get: async () => ({ content: "<script>1</script><p>A <b>b</b></p>", type: "rich" }) };
    await copyWithFeedback(store, "1", label("n"), T);
    assert.equal(await e.items[0]["text/html"].text(), "<p>A <b>b</b></p>");
    assert.equal(await e.items[0]["text/plain"].text(), "A b");
    await copyWithFeedback(store, "1", label("n"), { ...T, flavour: "code" });
    assert.deepEqual(e.log.at(-1), ["write", "<script>1</script><p>A <b>b</b></p>"]);
  } finally { e.restore(); }
});
test("copyHtmlWithFeedback passes opts.plain through", async () => {
  const e = env();
  try {
    await copyHtmlWithFeedback("<p>x</p>", label("n"), { ...T, plain: "PLAIN" });
    assert.equal(await e.items[0]["text/plain"].text(), "PLAIN");
  } finally { e.restore(); }
});

test("md snippet: Copy writes rendered html + the source as plain; code writes the source only", async () => {
  const e = env();
  try {
    const store = { get: async () => ({ content: "# T\n\n**b**", type: "md" }) };
    await copyWithFeedback(store, "1", label("n"), T);
    assert.match(await e.items[0]["text/html"].text(), /<h1>T<\/h1>/);
    assert.equal(await e.items[0]["text/plain"].text(), "# T\n\n**b**");
    await copyWithFeedback(store, "1", label("n"), { ...T, flavour: "code" });
    assert.deepEqual(e.log.at(-1), ["write", "# T\n\n**b**"]);
  } finally { e.restore(); }
});
