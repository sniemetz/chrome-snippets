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
    // content = the stored source (what "code" pastes); html and plain = the Copy flavours, made here: the page never renders or sanitizes.
    if (type === "rich" || type === "md") { const f = flavours(type, s.content); return { content: s.content, type, html: f.html, plain: f.plain }; }
    return { content: s.content, type };
  }
  return undefined;
}
