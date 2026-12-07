// "Maximize" for the manager window: grow our own window to at most 1024 x 800, then put it back.
const MAX_W = 1024;
const MAX_H = 800;

// current: { width, height }; screen: window.screen (availLeft, availTop, availWidth, availHeight).
// A dimension already larger than the target is not shrunk; the screen's available area is the limit.
export function maximizedBounds(current, screen) {
  const width = Math.min(Math.max(current.width, Math.min(MAX_W, screen.availWidth)), screen.availWidth);
  const height = Math.min(Math.max(current.height, Math.min(MAX_H, screen.availHeight)), screen.availHeight);
  return {
    left: (screen.availLeft ?? 0) + Math.round((screen.availWidth - width) / 2),
    top: (screen.availTop ?? 0) + Math.round((screen.availHeight - height) / 2),
    width,
    height,
  };
}

// windows: chrome.windows (getCurrent, update). Failures are swallowed: the editor stays usable at its current size.
export function createMaximizer({ windows, screen }) {
  let saved = null; // { id, bounds } while maximized
  let busy = false;
  const restore = async () => {
    if (!saved) return;
    const { id, bounds } = saved;
    saved = null;
    try { await windows.update(id, bounds); } catch { /* window gone */ }
  };
  return {
    get active() { return saved !== null; },
    restore,
    async toggle() {
      if (busy) return saved !== null;
      busy = true;
      try {
        if (saved) { await restore(); return false; }
        const w = await windows.getCurrent();
        if (w.state === "maximized" || w.state === "fullscreen") return false; // already as big as it gets
        await windows.update(w.id, { state: "normal", ...maximizedBounds(w, screen) });
        saved = { id: w.id, bounds: { left: w.left, top: w.top, width: w.width, height: w.height } };
        return true;
      } catch {
        return false;
      } finally {
        busy = false;
      }
    },
  };
}
