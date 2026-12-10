// Text for a manager list row: the tags line and the Copy pill tooltip.
const tagList = (meta) => (Array.isArray(meta?.tags) ? meta.tags : []);

// "a, b" or "" when the snippet has no tags.
export function tagsText(meta) {
  return tagList(meta).join(", ");
}

// Tooltip of a row's Copy pill: html, rich and md rows copy the formatted version (plain text beside it); plain rows copy the text.
export function rowCopyTip(meta, t) {
  return ["html", "rich", "md"].includes(meta?.type) ? t("copyFormattedTip") : t("copyContentTip");
}
