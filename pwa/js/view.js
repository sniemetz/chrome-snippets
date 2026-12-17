// List view-model: what the list screen shows for a query and a tag filter (same matching and order as the extension).
import { filterSnippets, previewOf } from "../lib/filter.js";
import { plainText } from "../lib/plain-text.js";

export function listItems(snippets, { query = "", tag = "" } = {}) {
  return filterSnippets(snippets, { query, tag }).map((s) => ({
    id: s.id, name: s.name, preview: previewOf(s.type, s.content), tags: s.tags, type: s.type,
  }));
}

// Text for the detail view: rich snippets as readable text (never their HTML tags), the other types as stored.
export const detailText = (snippet) => (snippet.type === "rich" ? plainText("rich", snippet.content) : snippet.content);
