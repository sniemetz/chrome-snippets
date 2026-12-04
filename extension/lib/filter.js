import { flavours } from "./flavours.js";
const lc = (s) => s.toLowerCase();

// Queries shorter than this match names and tags only; the content scan (the expensive part) needs 2+ characters.
export const MIN_CONTENT_QUERY = 2;

// Preview text: rich snippets show their derived plain text, not markup. (Search runs on the stored content, markup included.)
const previewText = (type, content) => flavours(type, content).plain;

export function sortSnippets(snippets) {
  return [...snippets].sort((a, b) => lc(a.name).localeCompare(lc(b.name)));
}

export function filterSnippets(snippets, { query = "", tag = "" } = {}) {
  const q = lc(query);
  const t = lc(tag);
  const out = snippets.filter((s) => {
    if (t && !s.tags.some((x) => lc(x) === t)) return false;
    if (!q) return true;
    return lc(s.name).includes(q) || s.tags.some((x) => lc(x).includes(q)) || (q.length >= MIN_CONTENT_QUERY && lc(s.content).includes(q));
  });
  return sortSnippets(out);
}

export function preview(content, max = 60) {
  return content.replace(/\r\n|\r|\n/g, " ").slice(0, max);
}

// Preview of a stored snippet; rich paragraphs run together on one line.
export const previewOf = (type, content) => {
  const text = previewText(type, content);
  return preview(type === "rich" ? text.replace(/\n+/g, " ") : text);
};
