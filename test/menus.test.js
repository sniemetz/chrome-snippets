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
