// Snippet type: "text" (default), "html" (code), "rich" (WYSIWYG-authored, sanitized HTML) or "md" (Markdown source). Anything else, or a missing value, reads as "text".
const TYPES = ["html", "rich", "md"];
export const normalizeType = (v) => (TYPES.includes(v) ? v : "text");
export const isHtml = (s) => normalizeType(s?.type) === "html";
export const isRich = (s) => normalizeType(s?.type) === "rich";
export const isMd = (s) => normalizeType(s?.type) === "md";
