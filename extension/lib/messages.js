import { normalizeType } from "./snippet-type.js";
import { flavours } from "./flavours.js";
// Service-worker side of the palette protocol. Pure: takes the store, returns a response.
export async function handleMessage(store, msg) {
  if (!msg || typeof msg !== "object") return undefined;
  if (msg.type === "snippet-search") {
    const query = typeof msg.query === "string" ? msg.query : "";
    return { metas: await store.search({ query }) };
  }
  if (msg.type === "snippet-content" && typeof msg.id === "string") {
    const s = await store.get(msg.id);
    if (!s) return { content: null, type: "text" };
    const type = normalizeType(s.type);
    // rich: content = derived plain text (what a plain insert uses), html = the sanitized flavour; the page never sanitizes
    if (type === "rich") { const f = flavours(type, s.content); return { content: f.plain, type, html: f.html }; }
    return { content: s.content, type };
  }
  return undefined;
}
