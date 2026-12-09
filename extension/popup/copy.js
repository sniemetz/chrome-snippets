// Copy helpers with temporary visible feedback in a label element.
import { t as defaultT } from "../lib/i18n.js";
import { copyHtml } from "../lib/clipboard.js";
import { normalizeType } from "../lib/snippet-type.js";
import { flavours } from "../lib/flavours.js";
const timers = new WeakMap();

function flash(el, message, ms) {
  if (el.dataset.orig === undefined) el.dataset.orig = el.textContent;
  el.textContent = message;
  clearTimeout(timers.get(el));
  timers.set(
    el,
    setTimeout(() => {
      el.textContent = el.dataset.orig;
      delete el.dataset.orig;
    }, ms),
  );
}

// Ends a running flash now: the label goes back to its original text and the pending restore is dropped.
export function cancelFlash(el) {
  clearTimeout(timers.get(el));
  timers.delete(el);
  if (el.dataset.orig !== undefined) {
    el.textContent = el.dataset.orig;
    delete el.dataset.orig;
  }
}

// Copies `text`, shows "Copied!" (or "Copy failed") in labelEl. With closeAfter the window
// closes shortly after a successful write (never before it finished).
export async function copyTextWithFeedback(text, labelEl, { closeAfter = false, flashMs = 1000, closeDelayMs = 600, t = defaultT } = {}) {
  let ok = true;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    ok = false;
  }
  flash(labelEl, ok ? t("copied") : t("copyFailed"), flashMs);
  if (ok && closeAfter) setTimeout(() => window.close(), closeDelayMs);
}

// HTML flavour (text/html + text/plain). A blocked HTML write falls back to plain text and the label says so.
export async function copyHtmlWithFeedback(content, labelEl, { closeAfter = false, flashMs = 1000, closeDelayMs = 600, t = defaultT, plain } = {}) {
  const res = await copyHtml(content, plain === undefined ? {} : { plain });
  flash(labelEl, res === "html" ? t("copied") : res === "plain" ? t("copiedPlain") : t("copyFailed"), flashMs);
  if (res !== "failed" && closeAfter) setTimeout(() => window.close(), closeDelayMs);
}

// Reads one snippet's content by id (the only content read) and copies it.
// opts.flavour: "html" | "code"; default = HTML for an html, rich or md snippet, plain text otherwise.
// html = rendered / sanitized HTML (with text/plain beside it); code = the stored source as text/plain only.
export async function copyWithFeedback(store, id, labelEl, opts = {}) {
  let snippet;
  try {
    snippet = await store.get(id);
  } catch {
    snippet = undefined;
  }
  if (!snippet) {
    flash(labelEl, (opts.t ?? defaultT)("copyFailed"), opts.flashMs ?? 1000);
    return;
  }
  const type = normalizeType(snippet.type);
  const f = flavours(type, snippet.content);
  const flavour = opts.flavour ?? (type === "text" ? "plain" : "html");
  if (flavour === "html" && f.html !== null) await copyHtmlWithFeedback(f.html, labelEl, { ...opts, plain: f.plain });
  else await copyTextWithFeedback(flavour === "code" ? f.code ?? f.plain : f.plain, labelEl, opts);
}
