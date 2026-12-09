// What a snippet puts on the clipboard: { plain: text/plain, html: text/html | null, code: the stored source as plain text | null }.
// Copy = html + plain; Copy as code = code only. Rendering and sanitizing happen here, on demand: use plainText() for previews and search.
import { normalizeType } from "./snippet-type.js";
import { sanitizeRich } from "./sanitize.js";
import { plainText } from "./plain-text.js";
import { markdownToHtml } from "./markdown.js";

export { plainText };

export function flavours(type, content) {
  const c = String(content ?? "");
  switch (normalizeType(type)) {
    case "html": return { plain: c, html: c, code: c };
    case "rich": return { plain: plainText("rich", c), html: sanitizeRich(c), code: c };
    case "md": return { plain: c, html: markdownToHtml(c), code: c };
    default: return { plain: c, html: null, code: null };
  }
}
