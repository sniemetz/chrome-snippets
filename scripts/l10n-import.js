// Usage: node scripts/l10n-import.js <file.csv>  ->  rewrites extension/_locales/<lang>/messages.json
import { readFileSync, writeFileSync } from "node:fs";
import { fromCsv, LOCALES } from "./l10n-csv.js";

const file = process.argv[2];
if (!file) { console.error("Usage: node scripts/l10n-import.js <file.csv>"); process.exit(1); }
const root = new URL("../", import.meta.url);
const path = (l) => new URL(`extension/_locales/${l}/messages.json`, root);

const base = Object.fromEntries(LOCALES.map((l) => [l, JSON.parse(readFileSync(path(l), "utf8"))]));
const out = fromCsv(readFileSync(file, "utf8"), base);
let changed = 0;
for (const l of LOCALES) {
  const next = JSON.stringify(out[l], null, 2) + "\n";
  if (next !== JSON.stringify(base[l], null, 2) + "\n") { writeFileSync(path(l), next); changed++; console.log(`Updated ${l}`); }
}
console.log(changed ? `${changed} language file(s) updated` : "No changes");
