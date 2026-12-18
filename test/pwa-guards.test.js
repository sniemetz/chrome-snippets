import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { STRINGS } from "../pwa/js/strings.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pwa = join(root, "pwa");

async function sources(dir = pwa) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    const rel = relative(pwa, p);
    if (rel === "lib" || rel === "spike") continue; // shared modules are guarded by their own tests; the spike is throwaway
    if (e.isDirectory()) out.push(...(await sources(p)));
    else if (/\.(js|html)$/.test(e.name)) out.push({ rel, text: await readFile(p, "utf8") });
  }
  return out;
}

test("no HTML or code-injection sinks in the PWA (snippet content must only ever be text)", async () => {
  const bad = /\binnerHTML\b|\bouterHTML\b|insertAdjacentHTML|document\.write\b|\beval\s*\(|new Function\b|\bsrcdoc\b|createContextualFragment|DOMParser|setHTMLUnsafe|parseFromString|insertHTML/;
  const files = await sources();
  assert.ok(files.length >= 8, "expected the PWA sources to be found");
  for (const f of files) assert.doesNotMatch(f.text, bad, f.rel);
});

test("every string key used in the UI exists, and every key is used", async () => {
  const files = await sources();
  const used = new Set();
  for (const f of files) {
    if (f.rel === join("js", "strings.js")) continue;
    for (const m of f.text.matchAll(/\bt\(\s*["'](\w+)["']/g)) used.add(m[1]);
    for (const m of f.text.matchAll(/data-s(?:-label|-placeholder)?="(\w+)"/g)) used.add(m[1]);
  }
  for (const k of used) assert.ok(k in STRINGS, `missing string ${k}`);
  for (const k of Object.keys(STRINGS)) assert.ok(used.has(k), `unused string ${k}`);
});

test("the rich editor (an HTML sink inside shared code) is imported by exactly one PWA file: js/editor.js", async () => {
  const importers = (await sources()).filter((f) => /rich-editor/.test(f.text)).map((f) => f.rel);
  assert.deepEqual(importers, [join("js", "editor.js")]);
});
