// What a snippet puts on the clipboard: { plain: text/plain, html: text/html | null }.
import { normalizeType } from "./snippet-type.js";
import { sanitizeRich } from "./sanitize.js";
import { toPlain } from "./plain.js";

export function flavours(type, content) {
  const c = String(content ?? "");
  switch (normalizeType(type)) {
    case "html": return { plain: c, html: c };
    case "rich": return { plain: toPlain(c), html: sanitizeRich(c) };
    default: return { plain: c, html: null };
  }
}
