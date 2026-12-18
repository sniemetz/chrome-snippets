// Full-screen veil while a Dropbox delete runs: everything else on the page is inert, so no other action can start.
export async function withBusy(text, fn, doc = document) {
  const veil = doc.createElement("div");
  veil.className = "busyveil";
  veil.setAttribute("role", "alert");
  const spin = doc.createElement("span");
  spin.className = "spinner";
  const label = doc.createElement("span");
  label.textContent = text;
  veil.append(spin, label);
  const others = [...doc.body.children].filter((n) => n.tagName !== "SCRIPT");
  for (const n of others) n.inert = true;
  doc.body.append(veil);
  try { return await fn(); } finally {
    for (const n of others) n.inert = false;
    veil.remove();
  }
}
