// Editing aids that are not part of the card format: room to type around block content,
// and the Markdown the editor hands back (without that room).
import { type Editor, Extension } from "@tiptap/core";
import {
  type EditorState,
  Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";

const BLOCKS = new Set([
  "imageRow",
  "videoEmbed",
  "table",
  "codeBlock",
  "blockMath",
  "horizontalRule",
]);
const KEY = new PluginKey("cardGaps");

/** A transaction that puts an empty line before a leading block (image row, code, formula, divider),
 *  between two blocks in a row, and after a trailing one; null when nothing is missing. */
export function gapsFor(state: EditorState): Transaction | null {
  const positions: number[] = [];
  let afterBlock = false;
  state.doc.forEach((node, offset, index) => {
    const block = BLOCKS.has(node.type.name);
    if (block && (index === 0 || afterBlock)) positions.push(offset);
    afterBlock = block;
  });
  if (afterBlock) positions.push(state.doc.content.size);
  if (!positions.length) return null;
  const tr = state.tr;
  for (const at of positions.reverse()) tr.insert(at, state.schema.nodes.paragraph.create());
  return tr.setMeta(KEY, true).setMeta("addToHistory", false);
}

export const isGapFill = (transaction: Transaction): boolean => transaction.getMeta(KEY) === true;

/** Keeps a clickable empty line on both sides of every image row, code block and formula,
 *  so text can always be written before, between and after them. */
export const BlockGaps = Extension.create({
  name: "cardGaps",
  onCreate() {
    const tr = gapsFor(this.editor.state);
    // the caret starts on the first line, so a card that opens with a picture is not shown selected
    if (tr) this.editor.view.dispatch(tr.setSelection(TextSelection.atStart(tr.doc)));
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: KEY,
        appendTransaction: (trs, _old, state) =>
          trs.some((t) => t.docChanged && !isGapFill(t)) ? gapsFor(state) : null,
      }),
    ];
  },
});

/** The card's Markdown (the empty lines around blocks are not written: write.js). */
export const editorMarkdown = (editor: Editor): string =>
  (editor.markdown?.serialize(editor.getJSON()) ?? "").trim();
