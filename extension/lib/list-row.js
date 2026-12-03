// Text for a manager list row: the tags line and the hover tooltip.
const tagList = (meta) => (Array.isArray(meta?.tags) ? meta.tags : []);

// "a, b" or "" when the snippet has no tags.
export function tagsText(meta) {
  return tagList(meta).join(", ");
}

// "Full name (a, b)", or just the name when there are no tags.
export function rowTooltip(meta) {
  const tags = tagsText(meta);
  return tags ? `${meta.name} (${tags})` : meta.name;
}
