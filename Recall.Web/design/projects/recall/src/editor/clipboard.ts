// What pasting and copying mean in a card. Pictures are stored, a lone YouTube or Vimeo link is a
// video, copied cards fill the card, code keeps its language, Markdown becomes formatting, and
// tables from a spreadsheet or a web page become the one kind of table a card can hold.
import type { Editor } from "@tiptap/core";
import type { Slice } from "@tiptap/pm/model";
import { readCardsText } from "../cardsMarkdown.ts";
import { CODE_LANGUAGES, guessLanguage } from "../codeColours.ts";
import { insertBlock } from "./blocks.ts";
import { readVideo, videoLink } from "./videoAddress.ts";

export type CopiedCard = { question: string; answer: string };
type PasteUi = {
  addFiles: (files: File[]) => unknown;
  pasteCard?: (card: CopiedCard) => boolean | undefined;
  say?: (text: string) => void;
};

export const MOST_ROWS = 40;
export const MOST_COLUMNS = 12;

/** One copied card (`Q: … A: …`) as { question, answer }, else null. */
export function readCopiedCard(text: string): CopiedCard | null {
  if (!/^\s*Q: ?\S/.test(text) || !/^A: ?/m.test(text)) return null;
  const { doc, problems } = readCardsText(`# Card\n${text.trim()}`);
  const cards = doc.topics[0]?.cards ?? [];
  if (problems.length || cards.length !== 1) return null;
  return { question: cards[0].question ?? "", answer: cards[0].answer ?? "" };
}

const SIGNS = [
  /^```/m,
  /^#{1,4} \S/m,
  /^\s*(?:[-*+]|\d+\.) \S.*\n\s*(?:[-*+]|\d+\.) \S/m,
  /^\|.+\|[ \t]*\n\|[ :|-]+\|/m,
  /^> \S/m,
  /\*\*[^\s*][^*\n]*\*\*/,
  /(?:^|\s)`[^`\n]+`/,
  /==[^\s=][^=\n]*==/,
  /\$\$[\s\S]+?\$\$/,
  /(?:^|\s)\$[^\s$][^$\n]*[\\^_{=][^$\n]*\$(?!\d)/,
  /!\[[^\]\n]*\]\(media\//,
  /^::: ?(?:images|video|center|right|justify)/m,
];
export const looksLikeMarkdown = (text: string) => SIGNS.some((sign) => sign.test(text));

const VSCODE: Record<string, string | null> = {
  javascriptreact: "javascript",
  typescriptreact: "typescript",
  html: "xml",
  shellscript: "bash",
  jsonc: "json",
  plaintext: null,
};
function vscode(data: DataTransfer) {
  try {
    const { mode } = JSON.parse(data.getData("vscode-editor-data") || "null") ?? {};
    if (!mode) return null;
    const id = mode in VSCODE ? VSCODE[mode] : mode;
    return { mode, language: CODE_LANGUAGES.some(([known]) => known === id) ? id : null };
  } catch {
    return null;
  }
}

const MOST_LETTERS = 100_000; // a card holds 1,000: more is a slip, and would stall the page

/** Handles a paste that is more than words; false leaves it to the editor. `ui`: { addFiles,
 *  pasteCard, say } */
export function pasteInto(editor: Editor, event: ClipboardEvent, ui: PasteUi): boolean {
  const data = event.clipboardData;
  if (!data) return false;
  const files = [...data.files];
  const html = data.getData("text/html");
  const text = data.getData("text/plain").replace(/\r\n?/g, "\n");
  // a spreadsheet also offers its cells as a picture: the table is what was meant
  if (files.some((f) => f.type.startsWith("image/")) && !/<table/i.test(html)) {
    void ui.addFiles(files);
    return true;
  }
  if (text.length > MOST_LETTERS) {
    queueMicrotask(() => ui.say?.("That is too long to paste into a card."));
    return true;
  }
  const plainOnly = (editor.view as unknown as { input?: { shiftKey?: boolean } }).input?.shiftKey; // Ctrl+Shift+V: exactly the words
  if (plainOnly || !text.trim() || editor.isActive("codeBlock")) return false;
  const card = readCopiedCard(text);
  if (card && ui.pasteCard?.(card)) return true;
  if (editor.isActive("table")) return false;

  const video = readVideo(text);
  if (video) {
    insertBlock(editor, { type: "videoEmbed", attrs: { src: videoLink(video), title: "" } });
    return true;
  }
  const code = vscode(data);
  if (code && code.mode !== "markdown") {
    if (!text.trim().includes("\n")) {
      editor.view.pasteText(text.trim());
      return true;
    }
    const content = [{ type: "text", text: text.replace(/^\n+|\s+$/g, "") }];
    const language = code.language ?? guessLanguage(text);
    insertBlock(editor, { type: "codeBlock", attrs: { language }, content });
    return true;
  }
  // Chat apps and web pages bring both; their HTML is already formatted, so it is used
  const rich = /<(?:p|li|strong|em|h[1-6]|table|pre|code|blockquote)\b/i.test(html);
  if ((!rich || code) && looksLikeMarkdown(text)) {
    const { content = [] } = editor.markdown?.parse(text) ?? {};
    if (!content.length) return false;
    const one = content.length === 1 && content[0].type === "paragraph";
    editor
      .chain()
      .focus()
      .insertContent(one ? (content[0].content ?? []) : content)
      .scrollIntoView()
      .run();
    return true;
  }
  // after the paste itself: a cut table must not pass for the whole one
  if ((html.match(/<tr\b/gi)?.length ?? 0) > MOST_ROWS)
    queueMicrotask(() => ui.say?.(`Only the first ${MOST_ROWS} rows were pasted.`));
  return false;
}

/** Tables from anywhere, made regular: one line of words per cell, merged cells written out,
 *  the first row as headings, no more than a card can show. */
function tidyTable(table: HTMLTableElement, doc: Document) {
  const rows = [...table.rows].slice(0, MOST_ROWS);
  const grid: { cell: HTMLTableCellElement | null }[][] = rows.map(() => []);
  rows.forEach((row, r) => {
    let c = 0;
    for (const cell of row.cells) {
      while (grid[r][c]) c += 1;
      if (c >= MOST_COLUMNS) break;
      const wide = Math.min(cell.colSpan || 1, MOST_COLUMNS - c);
      const high = Math.min(cell.rowSpan || 1, rows.length - r);
      for (let y = 0; y < high; y += 1)
        for (let x = 0; x < wide; x += 1) grid[r + y][c + x] = x || y ? { cell: null } : { cell };
      c += wide;
    }
  });
  const columns = Math.max(1, ...grid.map((row) => row.length));
  const clean = doc.createElement("table");
  grid.forEach((row, r) => {
    const line = clean.insertRow();
    for (let c = 0; c < columns; c += 1) {
      const from = row[c]?.cell;
      const to = doc.createElement(r ? "td" : "th");
      const align = from?.style?.textAlign || from?.getAttribute("align");
      if (align) to.style.textAlign = align;
      const p = doc.createElement("p");
      if (from) {
        for (const br of from.querySelectorAll("br")) br.replaceWith(" ");
        for (const block of from.querySelectorAll("p, div, li, h1, h2, h3, h4, h5, h6, ul, ol"))
          block.replaceWith(...block.childNodes, " ");
        p.append(...from.childNodes);
      }
      to.append(p);
      line.append(to);
    }
  });
  return clean;
}

/** Foreign HTML brought to what a card knows, before the editor reads it. */
export function cleanHtml(html: string): string {
  if (/data-pm-slice/.test(html) || !/<(?:table|h[1-6]|b |img|a )/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, "text/html"); // inert: runs and loads nothing
  for (const el of doc.querySelectorAll("style, script, meta, link, title")) el.remove();
  // Google Docs wraps everything in a <b> that is not bold
  for (const b of doc.querySelectorAll('b[id^="docs-internal-guid"]'))
    b.replaceWith(...b.childNodes);
  for (const h of doc.querySelectorAll("h1, h4, h5, h6")) {
    const to = doc.createElement(h.tagName === "H1" ? "h2" : "h3");
    to.append(...h.childNodes);
    h.replaceWith(to);
  }
  for (const table of [...doc.querySelectorAll("table")].reverse())
    if (!table.parentElement?.closest("table")) table.replaceWith(tidyTable(table, doc));
  return doc.body.innerHTML;
}

const ONLY_WORDS = new Set(["paragraph", "text", "hardBreak"]);
const WRAPS: Record<string, string> = { listItem: "bulletList", tableRow: "table" };
/** Copied text as other programs get it: words stay words; anything with structure is Markdown,
 *  which chats, notes and Recall itself read back. */
export function copiedText(editor: Editor | null, slice: Slice): string {
  const { content } = slice;
  const first = content.firstChild?.type.name;
  let plain = true;
  content.descendants((node) => {
    if (!ONLY_WORDS.has(node.type.name)) plain = false;
    return plain;
  });
  if (
    plain ||
    !first ||
    !editor?.markdown ||
    (content.childCount === 1 && first === "codeBlock") ||
    /^tableCell|^tableHeader/.test(first)
  )
    return content.textBetween(0, content.size, "\n", (leaf) =>
      leaf.type.name === "hardBreak" ? "\n" : "",
    );
  const nodes = content.toJSON();
  const wrap = WRAPS[first];
  return editor.markdown
    .serialize({ type: "doc", content: wrap ? [{ type: wrap, content: nodes }] : nodes })
    .trim();
}
