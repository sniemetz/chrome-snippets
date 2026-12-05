// Snippet type: "text" (default), "html" (code) or "rich" (WYSIWYG-authored, sanitized HTML). Anything else, or a missing value, reads as "text".
const TYPES = ["html", "rich"];
export const normalizeType = (v) => (TYPES.includes(v) ? v : "text");
export const isHtml = (s) => normalizeType(s?.type) === "html";
export const isRich = (s) => normalizeType(s?.type) === "rich";
