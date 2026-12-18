// Pure helpers for the tag field of the editor.
import { normalizeTags } from "../lib/tags.js";

// text may hold several tags separated by commas; known = every tag in the library (its spelling wins).
export const addTags = (current, text, known) => normalizeTags([...current, ...String(text).split(",")], [...current, ...known]);

export const removeTag = (current, tag) => current.filter((x) => x.toLowerCase() !== String(tag).toLowerCase());
