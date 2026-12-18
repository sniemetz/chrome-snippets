// Guards for localization: keys used in code exist, locales stay in parity, placeholders match.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { LOCALES, listLocaleDirs, loadMessages } from "./helpers/i18n.js";

const extRoot = new URL("../extension/", import.meta.url);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "_locales") continue;
    const u = new URL(name + (statSync(new URL(name, dir)).isDirectory() ? "/" : ""), dir);
    if (name.endsWith("/")) continue;
    if (statSync(u).isDirectory()) walk(u, out);
    else if (/\.(js|html|json)$/.test(name)) out.push(u);
  }
  return out;
}

// Static key references: t("k"), k("k"), data-i18n*="k", __MSG_k__. lib/i18n.js itself is excluded.
const PATTERNS = [
  /(?<![\w.])t\(\s*"([A-Za-z0-9_]+)"/g,
  /(?<![\w.])k\(\s*"([A-Za-z0-9_]+)"/g,
  /data-i18n(?:-placeholder|-title|-aria-label)?="([A-Za-z0-9_]+)"/g,
  /__MSG_([A-Za-z0-9_]+)__/g,
];
function usedKeys() {
  const used = new Set();
  for (const u of walk(extRoot)) {
    if (u.pathname.endsWith("/lib/i18n.js")) continue;
    const text = readFileSync(u, "utf8");
    for (const re of PATTERNS) for (const m of text.matchAll(re)) used.add(m[1]);
  }
  return used;
}
const tokens = (msg) => [...msg.message.matchAll(/\$([A-Za-z0-9_@]+)\$/g)].map((m) => m[1].toLowerCase()).sort();

test("locale folders are all allowed names and en exists", () => {
  const dirs = listLocaleDirs();
  assert.ok(dirs.includes("en"));
  for (const d of dirs) assert.ok(LOCALES.includes(d), `unexpected locale folder ${d}`);
});

test("manifest has default_locale en", () => {
  assert.equal(JSON.parse(readFileSync(new URL("manifest.json", extRoot), "utf8")).default_locale, "en");
});

test("every key used in code exists in en", () => {
  const en = loadMessages("en");
  const missing = [...usedKeys()].filter((key) => !en[key]);
  assert.deepEqual(missing, []);
});

test("no unused keys in en", () => {
  const used = usedKeys();
  const unused = Object.keys(loadMessages("en")).filter((key) => !used.has(key));
  assert.deepEqual(unused, []);
});

test("every en message has a description and every placeholder an example", () => {
  for (const [key, m] of Object.entries(loadMessages("en"))) {
    assert.ok(m.message && m.description, `${key}: message and description required`);
    for (const [n, p] of Object.entries(m.placeholders ?? {})) assert.ok(p.content && p.example, `${key}.${n}: content and example required`);
  }
});

test("every placeholder token in en's message is defined", () => {
  for (const [key, m] of Object.entries(loadMessages("en"))) {
    const defined = Object.keys(m.placeholders ?? {}).map((n) => n.toLowerCase());
    for (const tok of tokens(m)) assert.ok(defined.includes(tok), `${key}: $${tok}$ is not defined`);
  }
});

test("locales present have exactly en's keys and placeholders", () => {
  const en = loadMessages("en");
  for (const lang of listLocaleDirs().filter((l) => l !== "en")) {
    const loc = loadMessages(lang);
    assert.deepEqual(Object.keys(loc).sort(), Object.keys(en).sort(), `${lang}: key set differs from en`);
    for (const key of Object.keys(en)) {
      assert.deepEqual(tokens(loc[key]), tokens(en[key]), `${lang}.${key}: placeholders differ`);
      assert.deepEqual(Object.keys(loc[key].placeholders ?? {}).map((n) => n.toLowerCase()).sort(),
        Object.keys(en[key].placeholders ?? {}).map((n) => n.toLowerCase()).sort(), `${lang}.${key}: placeholder names differ`);
    }
  }
});

test("length report (warning only)", () => {
  const en = loadMessages("en");
  for (const lang of listLocaleDirs().filter((l) => l !== "en")) {
    const loc = loadMessages(lang);
    for (const [key, m] of Object.entries(en)) {
      // Only short UI labels matter for overflow: long sentences wrap.
      if (m.message.length < 4 || m.message.length > 40 || !loc[key]) continue;
      const ratio = loc[key].message.length / m.message.length;
      if (ratio > 1.5 && loc[key].message.length >= 16) console.warn(`LENGTH ${lang} ${key} ${loc[key].message.length}/${m.message.length} ${loc[key].message}`);
    }
  }
});

test("popup.html keeps English fallback text next to every data-i18n attribute", () => {
  const html = readFileSync(new URL("popup/popup.html", extRoot), "utf8");
  for (const el of html.matchAll(/<(\w+)([^>]*\sdata-i18n[^>]*)>([^<]*)/g)) {
    const [, tag, attrs, inner] = el;
    if (/\sdata-i18n="/.test(attrs)) assert.ok(inner.trim(), `<${tag}> with data-i18n has no fallback text`);
    if (/data-i18n-placeholder=/.test(attrs)) assert.match(attrs, /\splaceholder="[^"]+"/);
    if (/data-i18n-title=/.test(attrs)) assert.match(attrs, /\stitle="[^"]+"/);
    if (/data-i18n-aria-label=/.test(attrs)) assert.match(attrs, /\saria-label="[^"]+"/);
  }
});

// No English UI literals in code that must go through t(). Extend FILES as more files are converted.
const LITERAL_FILES = ["lib/overlay.js", "lib/menus.js", "background/sw.js", "popup/popup.js", "popup/data-menu.js", "popup/tags-panel.js", "popup/sync-panel.js", "popup/copy.js", "popup/attachments-panel.js"];
const LITERAL_PATTERNS = [
  /textContent\s*[:=]\s*[`"][A-Za-z]/, /title\s*:\s*[`"][A-Za-z]/, /toast\(\s*"/, /flashBadge\([^)]*"[A-Z][a-z]/, /showStatus\(\s*[`"]/, /askConfirm\(\s*[`"]/, /showNotice\(\s*[`"]/,
  /\bbtn\(\s*[`"]/, /placeholder\s*[:=]\s*[`"]/, /\.title\s*=\s*[`"]/, /ariaLabel\s*:\s*[`"]/, /new Option\(\s*[`"]/,
];
test("converted files contain no hard-coded English UI strings", () => {
  const offenders = [];
  for (const f of LITERAL_FILES) {
    readFileSync(new URL(f, extRoot), "utf8").split("\n").forEach((line, i) => {
      if (LITERAL_PATTERNS.some((re) => re.test(line))) offenders.push(`${f}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(offenders, []);
});

test("all 11 locales are present in _locales/", () => {
  const missing = LOCALES.filter((l) => !listLocaleDirs().includes(l));
  assert.deepEqual(missing, []);
});
