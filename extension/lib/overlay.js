// Injected into pages with scripting.executeScript({ func: openPalette, args: [metas] }).
// MUST stay self-contained: no imports, no references to module scope.
// `options.strings` = the localized texts (the injector builds them with t()); this function cannot import anything.
// `metas` = [{ id, name, tags, preview }]. Content is never sent to the page up front:
// searching asks the service worker ("snippet-search"), picking fetches one body ("snippet-content").
export function openPalette(metas, options) {
  // copyOnly: used when the page's frame refused injection; picking copies instead of inserting.
  const copyOnly = !!(options && options.copyOnly);
  const S = (options && options.strings) || {};
  const HOST_ID = "__chrome_snippets_palette__";
  if (document.getElementById(HOST_ID)) return;

  const NON_TEXT = ["button", "checkbox", "radio", "submit", "file", "color", "range", "image", "reset", "hidden"];
  const isTextField = (el) =>
    !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !NON_TEXT.includes(el.type)));
  const isEditable = (el) => !!el && (isTextField(el) || el.isContentEditable === true);
  const readValue = (el) => (isTextField(el) ? el.value : el.textContent);

  // Save target field, caret and selection before focus moves to the palette.
  let target = document.activeElement;
  while (target && target.shadowRoot && target.shadowRoot.activeElement) target = target.shadowRoot.activeElement;
  let saved = null;
  if (isTextField(target)) {
    saved = { start: target.selectionStart, end: target.selectionEnd };
  } else if (isEditable(target)) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) saved = { range: sel.getRangeAt(0).cloneRange() };
  }

  function toast(text) {
    const h = document.createElement("div");
    h.style.cssText = "position:fixed;left:50%;bottom:32px;transform:translateX(-50%);z-index:2147483647;";
    const r = h.attachShadow({ mode: "closed" });
    const st = document.createElement("style");
    st.textContent =
      ".t{font:14px system-ui,sans-serif;background:#1f2328;color:#fff;padding:8px 14px;border-radius:6px;box-shadow:0 2px 10px #0006}";
    const d = document.createElement("div");
    d.className = "t";
    d.textContent = text;
    r.append(st, d);
    document.documentElement.append(h);
    setTimeout(() => h.remove(), 2000);
  }

  // Plain-text copy: Clipboard API, else execCommand("copy") on a hidden textarea.
  async function plainCopy(content) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(content);
      ok = true;
    } catch (e) {
      try {
        const ta = document.createElement("textarea");
        ta.value = content;
        ta.style.cssText = "position:fixed;opacity:0;";
        document.body.append(ta);
        ta.select();
        ok = document.execCommand("copy");
        ta.remove();
      } catch (e2) {
        ok = false;
      }
    }
    return ok;
  }

  // The palette held focus; give it back so Ctrl+V lands in the field (or iframe) the user was in.
  const refocus = () => { if (target && target.isConnected && target.focus) target.focus(); };

  async function copyFallback(content) {
    toast((await plainCopy(content)) ? S.copiedPaste : S.copyFailed);
    refocus();
  }

  // HTML flavour (text/html = content; text/plain = plain, default the content). Never inserted into the page: the user
  // presses Ctrl+V and the target app sanitizes it. Blocked frame or no ClipboardItem: plain text instead, and the toast says so.
  // For rich snippets the service worker already sanitized `content` and derived `plain`.
  async function copyHtmlFlavour(content, plain) {
    if (plain === undefined) plain = content;
    let res = "failed";
    try {
      if (typeof ClipboardItem === "undefined") throw new Error("no ClipboardItem");
      await navigator.clipboard.write([
        new ClipboardItem({ "text/html": new Blob([content], { type: "text/html" }), "text/plain": new Blob([plain], { type: "text/plain" }) }),
      ]);
      res = "html";
    } catch (e) {
      res = (await plainCopy(plain)) ? "plain" : "failed";
    }
    toast(res === "html" ? S.copiedHtml : res === "plain" ? S.copiedPlainOnly : S.copyFailed);
    refocus();
  }

  function insert(content) {
    let ok = false;
    if (!copyOnly && isEditable(target) && target.isConnected) {
      try {
        target.focus();
        if (saved && saved.range) {
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(saved.range);
        } else if (saved && isTextField(target) && target.setSelectionRange && saved.start != null) {
          target.setSelectionRange(saved.start, saved.end);
        }
        const before = readValue(target);
        ok = document.execCommand("insertText", false, content);
        if (ok && readValue(target) === before) ok = false;
      } catch (e) {
        ok = false;
      }
    }
    if (!ok) copyFallback(content);
  }

  // ----- UI -----
  const host = document.createElement("div");
  host.id = HOST_ID;
  host.style.cssText = "position:fixed;inset:0;z-index:2147483647;";
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    :host{all:initial}
    *{box-sizing:border-box}
    .bd{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;
      font:14px system-ui,sans-serif;color:#1f2328}
    .p{width:min(480px,92vw);max-height:min(420px,80vh);background:#fff;border-radius:8px;box-shadow:0 8px 32px #0007;
      display:flex;flex-direction:column;padding:10px;gap:8px}
    input{font:inherit;padding:8px;border:1px solid #d0d7de;border-radius:4px;background:#fff;color:inherit}
    input:focus{background:#fffbe0;border-color:#2563eb;outline:none}
    ul{list-style:none;margin:0;padding:0;overflow-y:auto}
    li{padding:6px 8px;border-radius:4px;cursor:pointer}
    li.sel{background:#dbeafe}
    .nl{display:flex;gap:8px;align-items:baseline}
    .n{font-weight:600;flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .tg{flex:0 0 auto;max-width:40%;font-size:12px;color:#656d76;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .p.x{width:min(900px,94vw)}
    .top{display:flex;gap:8px;align-items:center}
    .sw{position:relative;flex:1;min-width:0;display:flex}
    .sw input{flex:1;min-width:0;padding-right:26px}
    .sp{position:absolute;right:8px;top:50%;width:12px;height:12px;margin-top:-6px;border:2px solid #656d76;border-right-color:transparent;border-radius:50%;animation:sp .8s linear infinite;pointer-events:none}
    @keyframes sp{to{transform:rotate(360deg)}}
    @media (prefers-reduced-motion:reduce){.sp{animation:none;opacity:.6}}
    .tog,.pb{font:inherit;font-size:12px;padding:4px 10px;border:1px solid #d0d7de;border-radius:12px;background:#fff;color:#1f2328;cursor:pointer;flex:0 0 auto}
    .cols{display:flex;gap:8px;min-height:0;flex:1;overflow:hidden}
    .cols ul{flex:1 1 50%;min-width:0}
    .pane{flex:1 1 50%;min-width:0;display:flex;flex-direction:column;gap:8px}
    .pane textarea{flex:1;min-height:180px;resize:none;font:12px ui-monospace,monospace;padding:8px;border:1px solid #d0d7de;border-radius:4px;background:#fff;color:inherit}
    .pbrow{display:flex;gap:8px;flex-wrap:wrap}
    .pill{flex:0 0 auto;font:inherit;font-size:11px;padding:0 8px;border:1px solid #d0d7de;border-radius:10px;background:#fff;color:#1f2328;cursor:pointer}
    .pv{font-size:12px;color:#656d76;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .e{padding:8px;color:#656d76}
    @media (prefers-color-scheme:dark){
      .bd{color:#e6edf3}.p{background:#1b1f24}input{background:#23282e;border-color:#3d444d}input:focus{background:#3a3720;border-color:#3b82f6}
      li.sel{background:#1e3a8a}.pv,.e,.tg{color:#8b949e}.pill,.tog,.pb{background:#23282e;border-color:#3d444d;color:#e6edf3}.pane textarea{background:#23282e;border-color:#3d444d}
    }`;
  const bd = document.createElement("div");
  bd.className = "bd";
  const panel = document.createElement("div");
  panel.className = "p";
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = S.searchPlaceholder;
  const ul = document.createElement("ul");
  const top = document.createElement("div");
  top.className = "top";
  const tog = document.createElement("button");
  tog.className = "tog";
  tog.type = "button";
  tog.textContent = S.showRaw;
  const sw = document.createElement("div"); // search box wrapper: holds the spinner shown while a search runs
  sw.className = "sw";
  const spin = document.createElement("span");
  spin.className = "sp";
  spin.hidden = true;
  sw.append(input, spin);
  top.append(sw, tog);
  const cols = document.createElement("div"); // list on the left; the raw-content pane joins it on the right when expanded
  cols.className = "cols";
  cols.append(ul);
  panel.append(top, cols);
  bd.append(panel);
  root.append(style, bd);

  // Expanded: a read-only textarea shows the selected snippet's content as text (nothing is rendered in the host page).
  let expanded = false;
  let pane = null, paneTa = null, paneBtns = null, paneSeq = 0;
  function setPaneButtons(m, type) {
    paneBtns.replaceChildren();
    const add = (label, fn) => {
      const b = document.createElement("button");
      b.className = "pb";
      b.type = "button";
      b.textContent = label;
      b.addEventListener("click", fn);
      paneBtns.append(b);
    };
    if (type === "html" || type === "rich" || type === "md") { add(S.copyRich, () => choose(m, "default")); add(S.pasteAsCode, () => choose(m, "raw")); }
    else add(S.pasteSnippet, () => choose(m, "default"));
  }
  function loadPane() {
    if (!expanded || !pane) return;
    const m = shown[idx];
    const mine = ++paneSeq; // the latest request wins
    paneBtns.replaceChildren(); // no buttons until this snippet's content is here
    if (!m) { paneTa.value = ""; return; }
    chrome.runtime.sendMessage({ type: "snippet-content", id: m.id }).then(
      (res) => {
        if (mine !== paneSeq || !host.isConnected || !pane || !res || typeof res.content !== "string") return;
        paneTa.value = res.content;
        setPaneButtons(m, res.type ?? m.type);
      },
      () => {},
    );
  }
  function setExpanded(on) {
    expanded = on;
    panel.className = on ? "p x" : "p";
    tog.textContent = on ? S.hideRaw : S.showRaw;
    if (on) {
      pane = document.createElement("div");
      pane.className = "pane";
      paneTa = document.createElement("textarea");
      paneTa.readOnly = true;
      paneTa.addEventListener("keydown", (e) => { if (e.key !== "Tab") onKey(e); }); // same keys as the search box
      paneBtns = document.createElement("div");
      paneBtns.className = "pbrow";
      pane.append(paneTa, paneBtns);
      cols.append(pane);
      loadPane();
    } else {
      paneSeq++;
      if (pane) pane.remove();
      pane = paneTa = paneBtns = null;
    }
  }
  tog.addEventListener("click", () => setExpanded(!expanded));

  let shown = metas;
  let idx = 0;
  let seq = 0;
  function render() {
    if (idx >= shown.length) idx = Math.max(0, shown.length - 1);
    ul.replaceChildren();
    if (!shown.length) {
      const e = document.createElement("li");
      e.className = "e";
      e.textContent = input.value ? S.noMatches : S.noSnippets;
      ul.append(e);
      return;
    }
    shown.forEach((m, i) => {
      const li = document.createElement("li");
      if (i === idx) li.className = "sel";
      // Hover: "Full name (tag A, tag B)" (the manager and popup lists show the full name and tags on hover instead).
      const tagText = Array.isArray(m.tags) ? m.tags.join(", ") : "";
      li.title = tagText ? `${m.name} (${tagText})` : m.name;
      const nl = document.createElement("div");
      nl.className = "nl";
      const n = document.createElement("div");
      n.className = "n";
      n.textContent = m.name;
      nl.append(n);
      if (tagText) {
        const tg = document.createElement("div");
        tg.className = "tg";
        tg.textContent = tagText;
        nl.append(tg);
      }
      if (i === idx && (m.type === "html" || m.type === "rich" || m.type === "md")) { // code pill: insert the stored source as plain text instead of copying the HTML flavour
        const pill = document.createElement("button");
        pill.className = "pill";
        pill.type = "button";
        pill.textContent = S.codePill;
        pill.addEventListener("click", (ev) => { ev.stopPropagation(); choose(m, "raw"); });
        nl.append(pill);
      }
      const p = document.createElement("div");
      p.className = "pv";
      p.textContent = m.preview;
      li.append(nl, p);
      li.addEventListener("click", () => { if (expanded) { idx = i; render(); loadPane(); } else choose(m); });
      ul.append(li);
    });
    const sel = ul.querySelector(".sel");
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: "nearest" });
  }

  let timer = null;
  function search() {
    const mine = ++seq;
    const spinTimer = setTimeout(() => { if (mine === seq) spin.hidden = false; }, 150); // only if the search is not instant
    const done = () => { clearTimeout(spinTimer); if (mine === seq) spin.hidden = true; };
    chrome.runtime.sendMessage({ type: "snippet-search", query: input.value }).then(
      (res) => {
        done();
        if (mine !== seq || !host.isConnected || !res) return;
        shown = res.metas || [];
        idx = 0;
        render();
        loadPane();
      },
      done,
    );
  }

  function close() {
    host.remove();
    if (target && target.isConnected && target.focus) target.focus();
  }
  // mode "default": text inserts; html, rich and md copy the HTML flavour. mode "raw": insert the stored source ("code") as plain text.
  function choose(m, mode = "default") {
    host.remove();
    chrome.runtime.sendMessage({ type: "snippet-content", id: m.id }).then(
      (res) => {
        if (!res || typeof res.content !== "string") { toast(S.notFound); return; }
        const type = res.type ?? m.type;
        const formatted = type === "html" || type === "rich" || type === "md";
        if (formatted && mode !== "raw") {
          const html = type === "html" ? res.html ?? res.content : res.html;
          const plain = typeof res.plain === "string" ? res.plain : res.content;
          if (typeof html === "string" && html) copyHtmlFlavour(html, plain);
          else insert(plain); // nothing left to format (for example a rich snippet that sanitizes to nothing)
        } else insert(res.content);
      },
      () => toast(S.unavailable),
    );
  }

  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(search, 150); });
  function onKey(e) {
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); idx = Math.max(0, Math.min(idx + 1, shown.length - 1)); render(); loadPane(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); idx = Math.max(idx - 1, 0); render(); loadPane(); }
    else if (e.key === "Enter") { e.preventDefault(); if (shown[idx]) choose(shown[idx], e.shiftKey ? "raw" : "default"); }
    else if (e.key === "Tab") { e.preventDefault(); }
  }
  input.addEventListener("keydown", onKey);
  bd.addEventListener("mousedown", (e) => { if (e.target === bd) close(); });
  // keep keystrokes away from page hotkeys
  for (const t of ["keydown", "keyup", "keypress"]) host.addEventListener(t, (e) => e.stopPropagation());
  input.addEventListener("blur", () => setTimeout(() => { if (host.isConnected && !(paneTa && root.activeElement === paneTa)) input.focus(); }, 0));

  document.documentElement.append(host);
  render();
  input.focus();
}
