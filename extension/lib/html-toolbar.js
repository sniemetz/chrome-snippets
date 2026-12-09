// Syntax toolbar for HTML code snippets (the shared shell plus the HTML actions). It inserts tags; nothing is rendered.
import { createSyntaxToolbar } from "./syntax-toolbar.js";
import { applyHtml, linkHtml, imageHtml, htmlLineBreak, htmlListEnter, htmlListTab } from "./html-edit.js";

// opts: { onInput(), t(key), doc? }
export function createHtmlToolbar(host, textarea, { onInput, t, doc }) {
  const spec = {
    buttons: [
      { label: "B", title: t("mdBold"), action: "bold" },
      { label: "I", title: t("mdItalic"), action: "italic" },
      { label: "U", title: t("htmlUnderline"), action: "underline" },
      { label: "S", title: t("mdStrike"), action: "strike" },
      { select: true, title: t("mdHeading"), options: [["", t("mdHeading")], ["h1", t("mdH1")], ["h2", t("mdH2")], ["h3", t("mdH3")]] },
      { label: "•", title: t("mdBullet"), action: "ul" },
      { label: "1.", title: t("mdNumbered"), action: "ol" },
      { label: "☑", title: t("mdTask"), action: "task" },
      { label: "❝", title: t("mdQuote"), action: "quote" },
      { label: "</>", title: t("mdCode"), action: "code" },
      { label: "{ }", title: t("mdCodeBlock"), action: "codeblock" },
      { label: "\u{1F517}", title: t("mdLink"), row: "link" },
      { label: "\u{1F5BC}", title: t("mdImage"), row: "image" },
      { label: "―", title: t("mdRule"), action: "rule" },
      { label: "▦", title: t("mdTable"), action: "table" },
      { label: "↵", title: t("htmlLineBreak"), action: "br" },
      { label: "¶", title: t("htmlParagraph"), action: "p" },
    ],
    apply: applyHtml, link: linkHtml, image: imageHtml, enter: htmlListEnter, shiftEnter: htmlLineBreak, tab: htmlListTab,
    strings: { alt: t("mdAltLabel"), url: t("mdUrlLabel"), apply: t("mdApply"), invalid: t("mdUrlInvalid") },
  };
  return createSyntaxToolbar(host, textarea, spec, { onInput, doc });
}
