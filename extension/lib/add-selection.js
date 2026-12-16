// "Add snippet" from a page selection: what to store for each type, and which type to preselect.
// Chrome's menu click only gives plain selectionText; the page's selection HTML is read separately and sanitized here.
import { sanitizeRich } from "./sanitize.js";
import { convertContent } from "./type-convert.js";
import { extractFragment } from "./html-capture.js";

// Tags that carry no formatting of their own: a selection with only these is plain text in paragraphs.
const PLAIN_TAGS = new Set(["p", "br"]);
const hasFormatting = (html) => [...html.matchAll(/<([a-z][a-z0-9]*)/gi)].some((m) => !PLAIN_TAGS.has(m[1].toLowerCase()));
// Visible text that is markup itself (a code view showing "<p>hi</p>").
const looksLikeMarkup = (text) => /^\s*<\/?[a-z!][^>]*>/i.test(text) && />\s*$/.test(text);

// text: selectionText; html: raw selection HTML from the page ("" when unreadable).
// Returns { text, html, rich, suggested }: html = the selection's HTML as is (for HTML snippets, like a manual paste),
// html is "" when the selection has no tag at all (plain text);
// rich = the sanitized copy (for Rich snippets only), "" unless the selection holds real formatting.
export function analyzeSelection({ text, html } = {}) {
  const plain = String(text ?? "");
  const clean = sanitizeRich(String(html ?? ""));
  const raw = extractFragment(String(html ?? ""));
  const formatted = clean && hasFormatting(clean);
  const suggested = formatted ? "rich" : looksLikeMarkup(plain) ? "html" : "text";
  return { text: plain, html: /<[a-z]/i.test(raw) ? raw : "", rich: formatted ? clean : "", suggested };
}

// Content to put in the editor for the chosen type.
export function contentForType(type, sel) {
  const { text = "", html = "", rich = "" } = sel ?? {};
  if (type === "rich") return rich || convertContent("text", "rich", text).content;
  if (type === "html") return html || text;
  return text; // text and md: the plain text
}
