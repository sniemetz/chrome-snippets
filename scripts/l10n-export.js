// Usage: node scripts/l10n-export.js  ->  docs/l10n/translations.csv
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { toCsv, LOCALES } from "./l10n-csv.js";

const root = new URL("../", import.meta.url);

const byLang = Object.fromEntries(LOCALES.map((l) => [l, JSON.parse(readFileSync(new URL(`extension/_locales/${l}/messages.json`, root), "utf8"))]));
mkdirSync(new URL("docs/l10n/", root), { recursive: true });
writeFileSync(new URL("docs/l10n/translations.csv", root), toCsv(byLang, LOCALES));
console.log(`Wrote docs/l10n/translations.csv (${Object.keys(byLang.en).length} keys, ${LOCALES.length} languages)`);
