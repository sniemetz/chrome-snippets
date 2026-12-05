// Content conversion when the user switches a snippet's type in the editor.
import { sanitizeRich } from "./sanitize.js";
import { toPlain } from "./plain.js";
import { escapeHtml } from "./entities.js";

// escapeHtml also escapes quotes; for paragraph text only & < > are needed.
const textEsc = (s) => escapeHtml(s).replace(/&quot;/g, '"');

export function convertContent(from, to, content) {
  const c = String(content ?? "");
  if (from === to) return { content: c, lossy: false };
  if (to === "rich" && from === "text") {
    return { content: c.split(/\r?\n/).filter((l) => l.trim()).map((l) => `<p>${textEsc(l)}</p>`).join(""), lossy: false };
  }
  if (to === "rich" && from === "html") {
    const s = sanitizeRich(c);
    return { content: s, lossy: s !== c };
  }
  if (from === "rich" && to === "text") return { content: toPlain(c), lossy: false };
  return { content: c, lossy: false }; // rich -> html keeps the code; text <-> html unchanged
}
