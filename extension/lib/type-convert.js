// Content conversion when the user switches a snippet's type in the editor.
import { sanitizeRich } from "./sanitize.js";
import { toPlain } from "./plain.js";
import { escapeHtml } from "./entities.js";
import { markdownToHtml } from "./markdown.js";

// escapeHtml also escapes quotes; for paragraph text only & < > are needed.
const textEsc = (s) => escapeHtml(s).replace(/&quot;/g, '"');

// Tags Rich text can hold (em / strong become i / b). Rendered Markdown using any other tag, or a link the sanitizer drops, loses markup in Rich.
const RICH_TAGS = new Set("p h1 h2 h3 b i u strong em ul ol li br hr a span table thead tbody tfoot tr th td".split(" "));
const losesMarkup = (html) =>
  [...html.matchAll(/<\/?([a-z][a-z0-9]*)/gi)].some((m) => !RICH_TAGS.has(m[1].toLowerCase())) ||
  [...html.matchAll(/\shref="([^"]*)"/gi)].some((m) => !/^(https?:\/\/|mailto:)/i.test(m[1]));

export function convertContent(from, to, content) {
  const c = String(content ?? "");
  if (from === to) return { content: c, lossy: false };
  if (from === "md" && to === "html") return { content: markdownToHtml(c), lossy: false };
  if (from === "md" && to === "rich") {
    const html = markdownToHtml(c);
    return { content: sanitizeRich(html), lossy: losesMarkup(html) };
  }
  if (to === "rich" && from === "text") {
    return { content: c.split(/\r?\n/).filter((l) => l.trim()).map((l) => `<p>${textEsc(l)}</p>`).join(""), lossy: false };
  }
  if (to === "rich" && from === "html") {
    const s = sanitizeRich(c);
    return { content: s, lossy: s !== c };
  }
  if (from === "rich" && to === "text") return { content: toPlain(c), lossy: false };
  return { content: c, lossy: false }; // rich -> html keeps the code; text <-> html, anything -> md and md -> text unchanged
}

// Text of the notice after a type switch, or null when there is nothing to say (no conversion, or nothing to convert).
// t: translate function (the key guard needs the static t("...") calls).
export function switchNotice(from, to, oldContent, lossy, t) {
  if (!String(oldContent ?? "").trim()) return null;
  if (lossy) return t("noticeToRichLossy");
  switch (`${from}>${to}`) {
    case "text>rich": case "html>rich": case "md>rich": return t("noticeToRich");
    case "rich>text": return t("noticeFromRich");
    case "rich>html": return t("noticeRichToHtml");
    case "md>html": return t("noticeMdToHtml");
    case "html>md": case "rich>md": return t("noticeToMd");
    default: return null;
  }
}
