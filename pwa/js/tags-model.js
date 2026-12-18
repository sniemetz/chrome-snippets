// Rows of the tag manager: { tag, count }, sorted case-insensitively (the extension's tagCounts).
import { tagCounts } from "../lib/tags.js";

export const tagRows = (metas) => tagCounts(metas);
