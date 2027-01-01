// Tables in cards: GitHub's Markdown table and nothing it cannot hold. The first row is the
// heading, a column has one alignment, a cell holds one line of formatted words, no cell spans
// two. ProseMirror's own table module (part of @tiptap/pm) does the selecting and the pasting.
import { Node } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import {
  type Command,
  type EditorState,
  Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  CellSelection,
  deleteColumn,
  deleteRow,
  deleteTable,
  goToNextCell,
  isInTable,
  moveTableColumn,
  selectedRect,
  tableEditing,
} from "@tiptap/pm/tables";

import { TABLE } from "./rules.ts";

declare module "@tiptap/core" {
  interface NodeConfig {
    tableRole?: string;
  }
}

const COLUMN_ALIGNS = ["left", "center", "right"];
const RULE: Record<string, string> = { left: ":--", center: ":-:", right: "--:" };

const cellAttributes = () => ({
  align: {
    default: null,
    parseHTML: (el: HTMLElement) => {
      const align = el.style?.textAlign || el.getAttribute("align");
      return align !== "left" && COLUMN_ALIGNS.includes(align ?? "") ? align : null;
    },
    renderHTML: ({ align }: { align?: string | null }) =>
      align ? { style: `text-align: ${align}` } : {},
  },
  // the table module reads these; Markdown has no spans, so they never change
  colspan: { default: 1, parseHTML: () => 1, renderHTML: () => ({}) },
  rowspan: { default: 1, parseHTML: () => 1, renderHTML: () => ({}) },
  colwidth: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
});

const cell = (name: string, tag: string, role: string) =>
  Node.create({
    name,
    content: "paragraph",
    tableRole: role,
    isolating: true,
    addAttributes: cellAttributes,
    parseHTML: () => [{ tag }],
    renderHTML: ({ HTMLAttributes }) => [
      tag,
      tag === "th" ? { ...HTMLAttributes, scope: "col" } : HTMLAttributes,
      0,
    ],
  });
export const TableCell = cell("tableCell", "td", "cell");
export const TableHeader = cell("tableHeader", "th", "header_cell");

export const TableRow = Node.create({
  name: "tableRow",
  content: "(tableHeader | tableCell)+",
  tableRole: "row",
  parseHTML: () => [{ tag: "tr" }],
  renderHTML: () => ["tr", 0],
});

/** First row headings, the rest cells, and each column aligned as its heading is. */
function tidy(state: EditorState) {
  const { tr, schema } = state;
  const { tableHeader, tableCell } = schema.nodes;
  state.doc.descendants((table, at) => {
    if (table.type.name !== "table") return table.type.name !== "paragraph";
    const aligns: (string | null)[] = [];
    table.firstChild?.forEach((head) => {
      aligns.push(head.attrs.align);
    });
    table.forEach((row, rowAt, r) => {
      let c = 0;
      row.forEach((node, cellAt) => {
        const type = r === 0 ? tableHeader : tableCell;
        const align = aligns[c] ?? null;
        if (node.type !== type || node.attrs.align !== align)
          tr.setNodeMarkup(at + rowAt + cellAt + 2, type, { ...node.attrs, align });
        c += 1;
      });
    });
    return false;
  });
  return tr.docChanged ? tr : null;
}

const emptyRow = (row: PmNode) => {
  let empty = true;
  row.forEach((c) => {
    if (c.firstChild?.content.size) empty = false;
  });
  return empty;
};

/** Puts the caret into a cell of the table that starts (inside) at `start`, `offset` into its words. */
function into(tr: Transaction, start: number, row: number, column: number, offset = 0) {
  const table = tr.doc.resolve(start).parent;
  let at = start;
  for (let r = 0; r < row; r += 1) at += table.child(r).nodeSize;
  const line = table.child(row);
  at += 1;
  for (let c = 0; c < column; c += 1) at += line.child(c).nodeSize;
  return tr.setSelection(TextSelection.near(tr.doc.resolve(at + 2 + offset)));
}

/** Enter in a table goes down a row, as in a spreadsheet; on the last row it adds one, and on an
 *  empty last row it leaves the table, as an empty item leaves a list. */
const enter: Command = (state, dispatch) => {
  if (!isInTable(state)) return false;
  const { map, table, tableStart, bottom, left } = selectedRect(state);
  const last = bottom === map.height;
  if (!last) {
    dispatch?.(into(state.tr, tableStart, bottom, left).scrollIntoView());
    return true;
  }
  if (map.height > 2 && emptyRow(table.child(map.height - 1))) {
    if (!dispatch) return true;
    const end = tableStart + table.content.size;
    const tr = state.tr.delete(end - (table.lastChild?.nodeSize ?? 0), end);
    const after = tr.mapping.map(tableStart + table.nodeSize - 1);
    if (!tr.doc.resolve(after).nodeAfter) tr.insert(after, state.schema.nodes.paragraph.create());
    dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1))).scrollIntoView());
    return true;
  }
  return addRowAfter(state, (tr) => dispatch?.(into(tr, tableStart, bottom, 0).scrollIntoView()));
};

const next: Command = (state, dispatch) =>
  isInTable(state) &&
  (goToNextCell(1)(state, dispatch) ||
    addRowAfter(state, (tr) => {
      const { tableStart, map } = selectedRect(state);
      dispatch?.(into(tr, tableStart, map.height, 0).scrollIntoView());
    }));

/** Delete with every cell chosen takes the table, not only its words. */
const removeWhole: Command = (state, dispatch) => {
  const { selection } = state;
  if (!(selection instanceof CellSelection)) return false;
  if (!selection.isRowSelection() || !selection.isColSelection()) return false;
  return deleteTable(state, dispatch);
};

function alignColumn(align: string): Command {
  return (state, dispatch) => {
    if (!isInTable(state)) return false;
    const { map, tableStart, left, right } = selectedRect(state);
    const { tr } = state;
    for (let column = left; column < right; column += 1) {
      const pos = tableStart + map.map[column];
      const attrs = { ...tr.doc.nodeAt(pos)?.attrs, align: align === "left" ? null : align };
      tr.setNodeMarkup(pos, null, attrs); // the heading; tidy() brings the rest of the column
    }
    dispatch?.(tr);
    return true;
  };
}

export const blankTable = (rows = 3, columns = 3) => ({
  type: "table",
  content: Array.from({ length: rows }, (_, r) => ({
    type: "tableRow",
    content: Array.from({ length: columns }, () => ({
      type: r ? "tableCell" : "tableHeader",
      content: [{ type: "paragraph" }],
    })),
  })),
});

/** What the table menu and the keys do; each is a ProseMirror command. */
export const TABLE_COMMANDS = {
  rowAbove: addRowBefore,
  rowBelow: addRowAfter,
  columnLeft: addColumnBefore,
  columnRight: addColumnAfter,
  alignLeft: alignColumn("left"),
  alignCenter: alignColumn("center"),
  alignRight: alignColumn("right"),
  deleteRow,
  deleteColumn,
  deleteTable,
};

const line = (cells: string[]) => `| ${cells.join(" | ")} |`;

/** The caret's column changes places with its neighbour; the caret stays in its cell. */
const moveColumn =
  (step: number): Command =>
  (state, dispatch) => {
    if (!isInTable(state)) return false;
    const { left: from, top, map, tableStart } = selectedRect(state);
    const to = from + step;
    if (to < 0 || to >= map.width) return true; // at the edge: nothing, and never "browser back"
    moveTableColumn({ from, to, select: false })(state, (tr) => {
      const { selection } = state;
      // with whole cells chosen there is no place in the words to keep
      const offset = selection instanceof CellSelection ? 0 : selection.$from.parentOffset;
      into(tr, tableStart, top, to, offset);
      dispatch?.(tr.scrollIntoView());
    });
    return true;
  };

export const Table = Node.create({
  name: "table",
  group: "block",
  content: "tableRow+",
  tableRole: "table",
  isolating: true,
  parseHTML: () => [{ tag: "table" }],
  renderHTML: () => ["div", { "data-table": "" }, ["table", ["tbody", 0]]],
  markdownTokenName: "table",
  ...TABLE,
  renderMarkdown: (node, helpers) => {
    const rows = (node.content ?? []).map((r) =>
      (r.content ?? []).map((c) =>
        helpers
          .renderChildren(c.content?.[0]?.content ?? [])
          .replace(/\s*\n\s*/g, " ")
          .replace(/\|/g, "\\|")
          .trim(),
      ),
    );
    if (!rows.length) return "";
    const rule = (node.content?.[0].content ?? []).map((c) => RULE[c.attrs?.align] ?? "---");
    return [line(rows[0]), line(rule), ...rows.slice(1).map(line)].join("\n");
  },
  addKeyboardShortcuts() {
    const run = (command: Command) => () => {
      const { state, view } = this.editor;
      return command(state, view.dispatch);
    };
    return {
      Tab: run(next),
      "Shift-Tab": run((state, dispatch) => goToNextCell(-1)(state, dispatch) || isInTable(state)),
      Enter: run(enter),
      "Shift-Enter": run(enter),
      Backspace: run(removeWhole),
      Delete: run(removeWhole),
      // the row moves with Alt+Up and Alt+Down like any other block: see blocks.ts
      "Alt-ArrowLeft": run(moveColumn(-1)),
      "Alt-ArrowRight": run(moveColumn(1)),
    };
  },
  addProseMirrorPlugins: () => [
    new Plugin({
      key: new PluginKey("cardTableTidy"),
      appendTransaction: (trs, _old, state) => (trs.some((t) => t.docChanged) ? tidy(state) : null),
    }),
    tableEditing(),
  ],
  extendNodeSchema(extension) {
    return { tableRole: extension.config.tableRole };
  },
});
