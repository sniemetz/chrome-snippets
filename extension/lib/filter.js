import { flavours } from "./flavours.js";
const lc = (s) => s.toLowerCase();

// The text a snippet is searched and previewed by: rich snippets are matched on their text, not their markup.
export const searchText = (type, content) => flavours(type, content).plain;

export function sortSnippets(snippets) {
  return [...snippets].sort((a, b) => lc(a.name).localeCompare(lc(b.name)));
}

export function filterSnippets(snippets, { query = "", tag = "" } = {}) {
  const q = lc(query);
  const t = lc(tag);
  const out = snippets.filter((s) => {
    if (t && !s.tags.some((x) => lc(x) === t)) return false;
    if (!q) return true;
    return lc(s.name).includes(q) || lc(searchText(s.type, s.content)).includes(q) || s.tags.some((x) => lc(x).includes(q));
  });
  return sortSnippets(out);
}

export function preview(content, max = 60) {
  return content.replace(/\r\n|\r|\n/g, " ").slice(0, max);
}

// Preview of a stored snippet; rich paragraphs run together on one line.
export const previewOf = (type, content) => {
  const text = searchText(type, content);
  return preview(type === "rich" ? text.replace(/\n+/g, " ") : text);
};
