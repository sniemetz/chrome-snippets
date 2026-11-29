// Pure CSV <-> messages.json conversion for translation editing (no file access here).
export const LOCALES = ["en", "de", "ja", "ro", "es", "fr", "pt_BR", "fi", "it", "nl", "hu"];
const tokens = (s) => [...String(s).matchAll(/\$[A-Za-z0-9_@]+\$/g)].map((m) => m[0].toUpperCase()).sort();

function cell(v) {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

// messagesByLang: { en: {key: {message, description?}}, de: {...} }. Row order follows en's key order.
export function toCsv(messagesByLang, langOrder) {
  const en = messagesByLang.en;
  const rows = [["key", "description", ...langOrder]];
  for (const key of Object.keys(en)) {
    rows.push([key, en[key].description ?? "", ...langOrder.map((l) => messagesByLang[l]?.[key]?.message ?? "")]);
  }
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

// RFC 4180 parser: quotes, doubled quotes, commas and newlines inside quotes, CRLF or LF, optional BOM.
export function parseCsv(text) {
  const src = text.replace(/^﻿/, "");
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      rows.push(row); row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

// Returns a copy of `base` with every language column's message replaced by the CSV cell.
// Throws (naming key and language) on an unknown key or language, or when a $PLACEHOLDER$ differs from English.
export function fromCsv(csv, base) {
  const [header, ...rows] = parseCsv(csv);
  const langs = header.slice(2);
  for (const l of langs) if (!base[l]) throw new Error(`Unknown language column: ${l}`);
  const out = JSON.parse(JSON.stringify(base));
  for (const r of rows) {
    const key = r[0];
    if (!base.en[key]) throw new Error(`Unknown key: ${key}`);
    langs.forEach((l, i) => {
      const text = r[2 + i] ?? "";
      if (!out[l][key]) throw new Error(`Key ${key} does not exist in ${l}`);
      if (JSON.stringify(tokens(text)) !== JSON.stringify(tokens(base.en[key].message))) {
        throw new Error(`Placeholders differ in ${l}.${key}: ${text}`);
      }
      out[l][key].message = text;
    });
  }
  return out;
}
