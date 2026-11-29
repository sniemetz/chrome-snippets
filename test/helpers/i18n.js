// Test helper: read real _locales files and mimic chrome.i18n.getMessage substitution.
import { readFileSync, readdirSync } from "node:fs";

const localesDir = new URL("../../extension/_locales/", import.meta.url);

export const LOCALES = ["en", "de", "ja", "ro", "es", "fr", "pt_BR", "fi", "it", "nl", "hu"];
export const listLocaleDirs = () => readdirSync(localesDir);
export const loadMessages = (lang) => JSON.parse(readFileSync(new URL(`${lang}/messages.json`, localesDir), "utf8"));

// Replaces $NAME$ with the placeholder content ($1..$9 = substitutions); "$$" is a literal "$".
export function substitute(entry, subs = []) {
  const list = Array.isArray(subs) ? subs : [subs];
  const ph = Object.fromEntries(Object.entries(entry.placeholders ?? {}).map(([n, p]) => [n.toLowerCase(), p.content]));
  return entry.message.replace(/\$\$|\$([A-Za-z0-9_@]+)\$/g, (m, name) => {
    if (m === "$$") return "$";
    const content = ph[name.toLowerCase()];
    if (content === undefined) return m;
    return content.replace(/\$([1-9])/g, (_, i) => list[Number(i) - 1] ?? "");
  });
}

export function makeT(lang = "en", messages = loadMessages(lang)) {
  return (key, subs) => (messages[key] ? substitute(messages[key], subs) : key);
}
