// Putting whole blocks into a card and moving them about.
import type { Editor, JSONContent } from "@tiptap/core";
import { NodeSelection, Selection, TextSelection, type Transaction } from "@tiptap/pm/state";

const MOVES = new Set(["listItem", "tableRow"]);
const blank = (node: { type: { name: string }; content: { size: number } }) =>
  node.type.name === "paragraph" && !node.content.size;

/** Code, pictures and tables reach their full height only once drawn: for a moment after they
 *  arrive, the caret is kept in view while they grow. */
export function keepInView(editor: Editor) {
  const here = () => !editor.isDestroyed && editor.view.hasFocus();
  requestAnimationFrame(() => {
    if (!here()) return;
    const watch = new ResizeObserver(() => here() && editor.commands.scrollIntoView());
    for (const el of [editor.view.dom, ...editor.view.dom.children]) watch.observe(el);
    setTimeout(() => watch.disconnect(), 1000);
  });
}

/** Puts a block in place of an empty line, else below the line with the caret. */
export function insertBlock(editor: Editor, node: JSONContent, focus = true) {
  const { $from, to } = editor.state.selection;
  const empty = $from.depth === 1 && !$from.parent.content.size;
  const at = empty
    ? { from: $from.before(1), to: $from.after(1) }
    : $from.depth
      ? $from.after(1)
      : to;
  keepInView(editor);
  const chain = editor.chain();
  if (focus) chain.focus();
  return chain.insertContentAt(at, node).scrollIntoView().run();
}

/** Keeps hold of a place while the text around it changes; the answer lets go and says where it is. */
export function holdPlace(editor: Editor, at?: number) {
  let place = at;
  const follow = ({ transaction }: { transaction: Transaction }) => {
    if (place != null) place = transaction.mapping.map(place);
  };
  editor.on("transaction", follow);
  return () => {
    editor.off("transaction", follow);
    return place;
  };
}

/** Alt+Up and Alt+Down: the line, list item, table row, picture or code block with the caret
 *  changes places with its neighbour, the caret staying in it. */
export function moveBlock(editor: Editor, step: number): boolean {
  const { state, view } = editor;
  const { $from, from, to } = state.selection;
  const picked = state.selection instanceof NodeSelection;
  let depth = $from.depth;
  while (depth > 1 && !MOVES.has($from.node(depth).type.name)) depth -= 1;
  if (picked && $from.depth === 0) depth = 1;
  if (depth < 1) return true;
  const parent = $from.node(depth - 1);
  const index = $from.index(depth - 1);
  const isRow = parent.type.name === "table";
  let other = index + step;
  // empty lines around pictures and code are only room to write: step over them
  if (depth === 1) while (parent.maybeChild(other) && blank(parent.child(other))) other += step;
  if (other < 0 || other >= parent.childCount) return true;
  if (isRow && (index === 0 || other === 0)) return true; // the heading row stays on top

  const startOf = (i: number) => {
    let at = $from.start(depth - 1);
    for (let k = 0; k < i; k += 1) at += parent.child(k).nodeSize;
    return at;
  };
  const node = parent.child(index);
  const begin = startOf(index);
  const { tr } = state;
  tr.delete(begin, begin + node.nodeSize);
  const target = step < 0 ? startOf(other) : startOf(other + 1) - node.nodeSize;
  tr.insert(target, node);
  const by = target - begin;
  tr.setSelection(
    picked
      ? NodeSelection.create(tr.doc, from + by)
      : to + by <= tr.doc.content.size
        ? TextSelection.between(tr.doc.resolve(from + by), tr.doc.resolve(to + by))
        : Selection.near(tr.doc.resolve(target)),
  );
  view.dispatch(tr.scrollIntoView());
  return true;
}
