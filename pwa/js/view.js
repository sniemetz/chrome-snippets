// List view-model: the rows the list screen shows, from the store's meta entries (already filtered and sorted by the store).
// The preview is part of the meta, so no content is read to draw the list.
import { plainText } from "../lib/plain-text.js";
export const itemsFromMeta = (metas) => metas.map((m) => ({ id: m.id, name: m.name, preview: m.preview, tags: m.tags, type: m.type }));

// Text for the detail view: rich snippets as readable text (never their HTML tags), the other types as stored.
export const detailText = (snippet) => (snippet.type === "rich" ? plainText("rich", snippet.content) : snippet.content);
