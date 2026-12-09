// The text/plain value of a snippet, cheaply: no Markdown rendering, no sanitizing. Used by previews and search, which run over the whole library.
import { normalizeType } from "./snippet-type.js";
import { toPlain } from "./plain.js";

export const plainText = (type, content) => {
  const c = String(content ?? "");
  return normalizeType(type) === "rich" ? toPlain(c) : c;
};
