// Everything the card editor can do, once: the toolbar, the "/" menu, the shortcuts and the
// shortcuts window all read this list, so they can never disagree.
//   run(editor, ui)  ui: { openFormula, openVideo, pickImages, nextMisspelt, help } (RichField)
//   keys: the shortcut, `also`: a second one · insert: shown in the "/" menu · words: what else
//   finds it there, in English and Lithuanian
import type { Editor } from "@tiptap/core";
import type { ComponentType } from "react";
import {
  IconBold,
  IconCode,
  IconCodeBlock,
  IconDivider,
  IconFormula,
  IconHighlight,
  IconImage,
  IconItalic,
  IconKeyboard,
  IconList,
  IconListNumbered,
  IconQuote,
  IconRedo,
  IconTable,
  IconTextCenter,
  IconTextJustify,
  IconTextLeft,
  IconTextRight,
  IconTextStyle,
  IconUndo,
  IconVideo,
} from "../components/Icons.tsx";
import { insertBlock, moveBlock } from "./blocks.ts";
import { blankTable, TABLE_COMMANDS } from "./table.ts";

export type FormulaAt = { latex?: string; display?: boolean; pos?: number | null };
export type VideoAt = { src?: string; title?: string; pos?: number | null };
export type EditorUi = {
  openFormula: (formula?: FormulaAt) => void;
  openVideo: (video?: VideoAt) => void;
  pickImages: () => void;
  nextMisspelt: () => void;
  help?: () => void;
  [key: string]: unknown;
};
export type EditorCommand = {
  id: string;
  label: string;
  icon?: ComponentType<{ size?: number }>;
  keys: string;
  also?: string;
  insert?: boolean;
  words?: string;
  run?: (editor: Editor, ui: EditorUi) => unknown;
};
export type CommandGroup = { group: string; items: EditorCommand[] };
type TableCommandId = keyof typeof TABLE_COMMANDS;

const chain = (editor: Editor) => editor.chain().focus();

/** Left needs no block; other alignments wrap the paragraphs in an alignBlock or change it. */
function setAlign(editor: Editor, align: string) {
  if (editor.isActive("table"))
    return runTable(editor, `align${align[0].toUpperCase()}${align.slice(1)}` as TableCommandId);
  if (align === "left") return chain(editor).lift("alignBlock").run();
  if (editor.isActive("alignBlock"))
    return chain(editor).updateAttributes("alignBlock", { align }).run();
  return chain(editor).wrapIn("alignBlock", { align }).run();
}

/** Size and font share one mark; clearing both removes it. */
export function setSpan(editor: Editor, patch: { font?: string | null; size?: string | null }) {
  const { font = null, size = null } = editor.getAttributes("cardSpan");
  const next = { font, size, ...patch };
  return (
    next.font || next.size
      ? chain(editor).setMark("cardSpan", next)
      : chain(editor).unsetMark("cardSpan")
  ).run();
}

export function runTable(editor: Editor, id: TableCommandId) {
  const done = TABLE_COMMANDS[id]?.(editor.state, editor.view.dispatch) ?? false;
  editor.view.focus();
  return done;
}

function insertTable(editor: Editor) {
  if (editor.isActive("table")) return runTable(editor, "rowBelow");
  const { $from } = editor.state.selection;
  const line = $from.depth ? $from.before(1) : $from.pos;
  const node = $from.depth ? $from.node(1) : null;
  const empty = node?.type.name === "paragraph" && !node.content.size;
  const after = line + (node?.nodeSize ?? 0);
  const at = empty ? { from: line, to: after } : after;
  const start = empty ? line : after;
  // four in: the table, its first row, that row's first cell, the cell's paragraph
  return chain(editor)
    .insertContentAt(at, blankTable())
    .setTextSelection(start + 4)
    .run();
}

function insertDivider(editor: Editor) {
  if (editor.isActive("table")) return insertBlock(editor, { type: "horizontalRule" });
  return chain(editor).setHorizontalRule().run();
}

export const COMMANDS: CommandGroup[] = [
  {
    group: "Text",
    items: [
      {
        id: "bold",
        label: "Bold",
        icon: IconBold,
        keys: "Mod+B",
        run: (e) => chain(e).toggleBold().run(),
      },
      {
        id: "italic",
        label: "Italic",
        icon: IconItalic,
        keys: "Mod+I",
        run: (e) => chain(e).toggleItalic().run(),
      },
      {
        id: "highlight",
        label: "Highlight",
        icon: IconHighlight,
        keys: "Mod+Shift+H",
        run: (e) => chain(e).toggleHighlight().run(),
      },
      {
        id: "code",
        label: "Inline code",
        icon: IconCode,
        keys: "Mod+E",
        run: (e) => chain(e).toggleCode().run(),
      },
      {
        id: "normal",
        label: "Normal text",
        icon: IconTextStyle,
        keys: "Alt+1",
        run: (e) => chain(e).setParagraph().run(),
      },
      {
        id: "heading",
        label: "Heading",
        icon: IconTextStyle,
        keys: "Alt+2",
        insert: true,
        words: "title h2 antraštė",
        run: (e) => chain(e).toggleHeading({ level: 2 }).run(),
      },
      {
        id: "subheading",
        label: "Subheading",
        icon: IconTextStyle,
        keys: "Alt+3",
        insert: true,
        words: "h3 paantraštė",
        run: (e) => chain(e).toggleHeading({ level: 3 }).run(),
      },
    ],
  },
  {
    group: "Insert",
    items: [
      {
        id: "image",
        label: "Image",
        icon: IconImage,
        keys: "Alt+I",
        insert: true,
        words: "picture photo paveikslėlis nuotrauka",
        run: (_, ui) => ui.pickImages(),
      },
      {
        id: "table",
        label: "Table",
        icon: IconTable,
        keys: "Alt+T",
        insert: true,
        words: "grid lentelė",
        run: insertTable,
      },
      {
        id: "video",
        label: "Video",
        icon: IconVideo,
        keys: "Alt+V",
        insert: true,
        words: "youtube vimeo vaizdo įrašas",
        run: (_, ui) => ui.openVideo(),
      },
      {
        id: "formula",
        label: "Formula",
        icon: IconFormula,
        keys: "Mod+M",
        insert: true,
        words: "math latex equation formulė",
        run: (_, ui) => ui.openFormula(),
      },
      {
        id: "codeBlock",
        label: "Code block",
        icon: IconCodeBlock,
        keys: "Alt+K",
        also: "Mod+Alt+C",
        insert: true,
        words: "program kodas",
        run: (e) => chain(e).toggleCodeBlock().run(),
      },
      {
        id: "bulletList",
        label: "Bulleted list",
        icon: IconList,
        keys: "Mod+Shift+8",
        insert: true,
        words: "points sąrašas",
        run: (e) => chain(e).toggleBulletList().run(),
      },
      {
        id: "orderedList",
        label: "Numbered list",
        icon: IconListNumbered,
        keys: "Mod+Shift+7",
        insert: true,
        words: "steps numeruotas sąrašas",
        run: (e) => chain(e).toggleOrderedList().run(),
      },
      {
        id: "quote",
        label: "Quote",
        icon: IconQuote,
        keys: "Mod+Shift+B",
        insert: true,
        words: "blockquote citata",
        run: (e) => chain(e).toggleBlockquote().run(),
      },
      {
        id: "divider",
        label: "Divider",
        icon: IconDivider,
        keys: "Alt+H",
        insert: true,
        words: "line rule skirtukas",
        run: insertDivider,
      },
    ],
  },
  {
    group: "Arrange",
    items: [
      {
        id: "left",
        label: "Align left",
        icon: IconTextLeft,
        keys: "Mod+Shift+L",
        run: (e) => setAlign(e, "left"),
      },
      {
        id: "center",
        label: "Centre",
        icon: IconTextCenter,
        keys: "Mod+Shift+E",
        run: (e) => setAlign(e, "center"),
      },
      {
        id: "right",
        label: "Align right",
        icon: IconTextRight,
        keys: "Mod+Shift+R",
        run: (e) => setAlign(e, "right"),
      },
      {
        id: "justify",
        label: "Justify",
        icon: IconTextJustify,
        keys: "Mod+Shift+J",
        run: (e) => setAlign(e, "justify"),
      },
      { id: "moveUp", label: "Move line or row up", keys: "Alt+Up", run: (e) => moveBlock(e, -1) },
      {
        id: "moveDown",
        label: "Move line or row down",
        keys: "Alt+Down",
        run: (e) => moveBlock(e, 1),
      },
      {
        id: "undo",
        label: "Undo",
        icon: IconUndo,
        keys: "Mod+Z",
        run: (e) => chain(e).undo().run(),
      },
      {
        id: "redo",
        label: "Redo",
        icon: IconRedo,
        keys: "Mod+Y",
        also: "Mod+Shift+Z",
        run: (e) => chain(e).redo().run(),
      },
      {
        id: "correct",
        label: "Correct the next underlined word",
        keys: "Alt+W",
        run: (_e, ui) => ui.nextMisspelt(),
      },
    ],
  },
];

/** What belongs to the whole card; CardTools and useCardWriting carry these out. */
export const CARD_COMMANDS: CommandGroup = {
  group: "Card",
  items: [
    { id: "next", label: "From question to answer", keys: "Enter" },
    { id: "newLine", label: "New line in the question", keys: "Shift+Enter" },
    { id: "save", label: "Save", keys: "Mod+Enter", also: "Mod+S" },
    { id: "preview", label: "Preview as studied", keys: "Alt+P" },
    { id: "copy", label: "Copy card", keys: "Alt+C" },
    { id: "spelling", label: "Spelling: both, English, Lithuanian, off", keys: "Alt+S" },
    { id: "help", label: "All shortcuts", icon: IconKeyboard, keys: "Mod+/" },
  ],
};

const all = [...COMMANDS, CARD_COMMANDS].flatMap((g) => g.items);
export const command: Record<string, EditorCommand> = Object.fromEntries(all.map((c) => [c.id, c]));
const byKeys = (items: EditorCommand[]) =>
  new Map(items.flatMap((c) => [c.keys, c.also].filter(Boolean).map((k) => [k, c])));
export const FIELD_KEYS = byKeys(COMMANDS.flatMap((g) => g.items));
export const CARD_KEYS = byKeys(
  CARD_COMMANDS.items.filter((c) => !/^(?:Shift\+)?Enter$/.test(c.keys)),
);

const INSERTS = COMMANDS.flatMap((g) => g.items).filter((c) => c.insert);
/** The "/" menu's choices for what was typed after the slash; a word's start counts. */
export function findInserts(query: string) {
  const q = query.toLowerCase();
  if (!q) return INSERTS;
  return INSERTS.filter((c) =>
    `${c.label} ${c.words ?? ""}`
      .toLowerCase()
      .split(/\s+/)
      .some((word) => word.startsWith(q)),
  );
}
