import { test } from "node:test";
import assert from "node:assert/strict";
import { createMenus, paletteStrings } from "../extension/lib/menus.js";
import { readFileSync } from "node:fs";
import { makeT } from "./helpers/i18n.js";

test("createMenus clears old menus first, then creates the four with translated titles", async () => {
  const calls = [];
  const cm = {
    removeAll: (cb) => { calls.push(["removeAll"]); cb(); },
    create: (o) => calls.push(["create", o.id, o.title]),
  };
  await createMenus(cm, makeT("en"));
  assert.deepEqual(calls, [
    ["removeAll"], ["create", "paste", "Paste snippet"], ["create", "allow", "Allow Snippets on this site"],
    ["create", "add", "Add as snippet"], ["create", "open", "Open Snippets"],
  ]);
});
test("paletteStrings has exactly the texts overlay.js reads (S.<name>)", () => {
  const src = readFileSync(new URL("../extension/lib/overlay.js", import.meta.url), "utf8");
  const used = [...new Set([...src.matchAll(/\bS\.([A-Za-z]+)/g)].map((m) => m[1]))].sort();
  assert.ok(used.length >= 7);
  assert.deepEqual(Object.keys(paletteStrings(makeT("en"))).sort(), used);
});

test("two overlapping createMenus calls (service worker start + onStartup) never create a duplicate id", async () => {
  // Chrome applies menu operations in call order; removeAll's callback runs later. Record the order, then replay it.
  const ops = [];
  const cm = {
    removeAll: (cb) => { ops.push(["clear"]); setTimeout(cb, 0); },
    create: (o) => ops.push(["create", o.id]),
  };
  await Promise.all([createMenus(cm, makeT("en")), createMenus(cm, makeT("en"))]);
  const ids = new Set();
  const dupes = [];
  for (const [op, id] of ops) {
    if (op === "clear") ids.clear();
    else if (ids.has(id)) dupes.push(id);
    else ids.add(id);
  }
  assert.deepEqual(dupes, []);
  assert.deepEqual([...ids].sort(), ["add", "allow", "open", "paste"]);
});

test("Open Snippets and Add snippet are limited to web and chrome:// pages, so they do not show in our own pages", async () => {
  const opts = {};
  const cm = { removeAll: (cb) => cb(), create: (o) => { opts[o.id] = o; } };
  await createMenus(cm, makeT("en"));
  const web = ["http://*/*", "https://*/*", "file:///*"];
  assert.deepEqual(opts.open.documentUrlPatterns, [...web, "chrome://*/*"]);
  assert.deepEqual(opts.add.documentUrlPatterns, [...web, "chrome://*/*"]);
  assert.ok(!opts.open.documentUrlPatterns.some((p) => p.startsWith("chrome-extension")));
  assert.deepEqual(opts.paste.documentUrlPatterns, web); // unchanged
});
