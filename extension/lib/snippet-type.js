// Snippet type: "text" (default) or "html". Anything else, or a missing value, reads as "text".
export const normalizeType = (v) => (v === "html" ? "html" : "text");
export const isHtml = (s) => normalizeType(s?.type) === "html";
