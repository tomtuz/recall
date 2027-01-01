import { type Editor, useEditorState } from "@tiptap/react";
import { type KeyboardEvent, memo, type ReactNode, useRef, useState } from "react";
import { command, type EditorUi, runTable, setSpan } from "../editor/commands.ts";
import { keyText } from "../editor/keys.ts";
import useMedia from "../useMedia.ts";
import {
  IconList,
  IconListNumbered,
  IconMore,
  IconTable,
  IconTextCenter,
  IconTextJustify,
  IconTextLeft,
  IconTextRight,
  IconTextStyle,
  IconTrash,
} from "./Icons.tsx";
import styles from "./RichToolbar.module.css";
import ToolMenu, { type ToolMenuGroup, type ToolMenuItem } from "./ToolMenu.tsx";

const ALIGN_ICONS: Record<string, typeof IconTextLeft> = {
  left: IconTextLeft,
  center: IconTextCenter,
  right: IconTextRight,
  justify: IconTextJustify,
};

// Twelve tools in groups, the groups in two halves of six (text formatting · things to insert),
// so a narrow box splits into two even rows. What each does is in editor/commands.ts.
const HALVES = [
  [
    ["bold", "italic", "highlight", "code"],
    ["style", "align"],
  ],
  [
    ["list", "image", "table"],
    ["formula", "codeBlock", "more"],
  ],
];
// A phone has one row: what most cards need. The rest lies behind "more", as rows of small keys.
const PHONE = ["bold", "italic", "highlight", "code", "list", "image", "more"];
const SHORT: Record<string, string> = { normal: "Text", subheading: "Subhead" }; // on a phone's keys
const PRESSED = ["bold", "italic", "highlight", "code", "codeBlock"];

type ToolbarState = Record<string, unknown> & {
  block?: string;
  size?: string;
  font?: string;
  list?: string;
  table?: boolean;
  align?: string;
};

const sameState = (a?: ToolbarState | null, b?: ToolbarState | null) => {
  if (a === b) return true;
  if (!a || !b) return false;
  return Object.keys(a).every((k) => a[k] === b[k]);
};
const readState = ({ editor: e }: { editor: Editor | null }): ToolbarState => ({
  ...Object.fromEntries(PRESSED.map((id) => [id, !!e?.isActive(id)])),
  block: e?.isActive("heading", { level: 2 })
    ? "heading"
    : e?.isActive("heading", { level: 3 })
      ? "subheading"
      : "normal",
  size: (e?.getAttributes("cardSpan").size as string) ?? "normal",
  font: (e?.getAttributes("cardSpan").font as string) ?? "sans",
  list: e?.isActive("bulletList") ? "bullet" : e?.isActive("orderedList") ? "ordered" : "",
  table: !!e?.isActive("table"),
  align: e?.isActive("table")
    ? ((e.getAttributes(e.isActive("tableHeader") ? "tableHeader" : "tableCell").align as string) ??
      "left")
    : e?.isActive("alignBlock")
      ? (e.getAttributes("alignBlock").align as string)
      : "left",
});

type MenuDef = {
  name: string;
  icon: ReactNode;
  active?: boolean;
  groups: ToolMenuGroup[];
};

type RichToolbarProps = {
  editor: Editor;
  label: ReactNode;
  disabled?: boolean;
  ui: EditorUi;
  compact?: boolean;
};

/** Formatting toolbar for a RichField: one Tab stop, arrow keys move between tools (the ARIA
 *  toolbar pattern). Toggles report their state with aria-pressed; menus hold text style,
 *  alignment, lists, a table's rows and columns, and the rest. The selection is never lost.
 *  On a phone (or with `compact`) one row; in a table the table's menu stands where images were.
 *  `ui` is what a command may open: see editor/commands.ts. */
function RichToolbarInner({
  editor,
  label,
  disabled = false,
  ui,
  compact = false,
}: RichToolbarProps) {
  const phone = useMedia("(pointer: coarse) and (max-width: 40rem)") || Boolean(compact);
  const narrow = useMedia("(max-width: 22.4rem)");
  const [chosen, setCurrent] = useState(0);
  const buttons = useRef<Array<HTMLElement | null>>([]);
  const state = (useEditorState({ editor, equalityFn: sameState, selector: readState }) ??
    {}) as ToolbarState;
  const row = PHONE.filter((id) => id !== "code" || !narrow).map((id) =>
    id === "image" && state.table ? "table" : id,
  );
  const tools = phone ? row : HALVES.flat(2);
  const current = Math.min(chosen, tools.length - 1); // a narrower window has fewer tools
  const run = (id: string) => () => command[id].run?.(editor, ui);
  const item = (id: string, extra?: Partial<ToolMenuItem>): ToolMenuItem => {
    const { label: name, icon, keys } = command[id];
    return { id, label: name, icon, keys, run: run(id), ...extra };
  };
  const table = (
    id: Parameters<typeof runTable>[1],
    name: string,
    icon?: ToolMenuItem["icon"],
  ): ToolMenuItem => ({
    id,
    label: name,
    icon,
    run: () => runTable(editor, id),
  });
  const span = (
    id: string,
    name: string,
    patch: Record<string, string | null>,
    checked: boolean,
    sample = id,
  ): ToolMenuItem => ({
    id,
    label: name,
    sample,
    checked,
    run: () => setSpan(editor, patch),
  });

  const menus = (): Record<string, MenuDef> => ({
    style: {
      name: "Text style",
      icon: <IconTextStyle size={18} />,
      groups: [
        {
          label: "Block",
          items: ["normal", "heading", "subheading"].map((id) =>
            item(id, {
              icon: undefined,
              sample: id,
              short: SHORT[id],
              checked: state.block === id,
            }),
          ),
        },
        {
          label: "Size",
          items: [
            span("small", "Small", { size: "small" }, state.size === "small"),
            {
              ...span("size-normal", "Normal size", { size: null }, state.size === "normal"),
              short: "Normal",
            },
            span("large", "Large", { size: "large" }, state.size === "large"),
          ],
        },
        {
          label: "Font",
          items: [
            span("sans", "Sans", { font: null }, state.font === "sans"),
            span("serif", "Serif", { font: "serif" }, state.font === "serif"),
          ],
        },
      ],
    },
    align: {
      name: "Alignment",
      icon: (() => {
        const Icon = ALIGN_ICONS[state.align ?? ""] ?? IconTextLeft;
        return <Icon size={18} />;
      })(),
      groups: [
        {
          label: state.table ? "Align the column" : "Align text",
          items: ["left", "center", "right", ...(state.table ? [] : ["justify"])].map((id) =>
            item(id, { checked: state.align === id }),
          ),
        },
      ],
    },
    list: {
      name: "List",
      active: !!state.list,
      icon: state.list === "ordered" ? <IconListNumbered size={18} /> : <IconList size={18} />,
      groups: [
        {
          label: "List",
          items: [
            item("bulletList", { checked: state.list === "bullet" }),
            item("orderedList", { checked: state.list === "ordered" }),
          ],
        },
      ],
    },
    table: {
      name: "Table",
      active: true,
      icon: <IconTable size={18} />,
      groups: [
        {
          label: "Row",
          items: [
            table("rowAbove", "Add above"),
            table("rowBelow", "Add below"),
            table("deleteRow", "Delete row"),
          ],
        },
        {
          label: "Column",
          items: [
            table("columnLeft", "Add left"),
            table("columnRight", "Add right"),
            table("deleteColumn", "Delete column"),
          ],
        },
        { label: "Table", items: [table("deleteTable", "Delete table", IconTrash)] },
      ],
    },
    more: {
      name: "More",
      icon: <IconMore size={18} />,
      groups: [
        { label: "Insert", items: ["video", "quote", "divider"].map((id) => item(id)) },
        { label: "Edit", items: ["undo", "redo"].map((id) => item(id)) },
        ...(ui.help ? [{ label: "Help", items: [item("help", { run: ui.help })] }] : []),
      ],
    },
  });

  /** A phone's "more": every tool that is not in its row, each group one line of keys. */
  function phoneGroups({ style, align }: Record<string, MenuDef>) {
    const [block, size, font] = style.groups;
    const inserts = ["code", "image", "table", "formula", "codeBlock", "video", "quote", "divider"];
    const rowSet = new Set(row);
    const keys = (group: ToolMenuGroup): ToolMenuGroup => ({ ...group, row: true });
    return [
      keys({
        label: "Insert",
        items: inserts.filter((id) => !rowSet.has(id)).map((id) => item(id)),
      }),
      keys({ ...block, label: "Style" }),
      keys(size),
      keys(font),
      keys({ ...align.groups[0], label: "Align" }),
      keys({ label: "Edit", items: ["undo", "redo"].map((id) => item(id)) }),
    ];
  }

  function onKeyDown(event: KeyboardEvent) {
    const last = tools.length - 1;
    const next = (
      {
        ArrowRight: current + 1,
        ArrowLeft: current - 1,
        Home: 0,
        End: last,
      } as Record<string, number>
    )[event.key];
    if (next === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const index = next < 0 ? last : next > last ? 0 : next;
    setCurrent(index);
    buttons.current[index]?.focus();
  }

  const drawn = menus();
  if (phone) drawn.more.groups = phoneGroups(drawn);
  function render(id: string) {
    const i = tools.indexOf(id);
    const common = {
      ref: (el: HTMLElement | null) => {
        buttons.current[i] = el;
      },
      tabIndex: i === current ? 0 : -1,
      onFocus: () => setCurrent(i),
      disabled: disabled || !editor,
    };
    const menu = id !== "table" || state.table ? drawn[id] : null;
    if (menu)
      return (
        <ToolMenu
          key={id}
          {...common}
          label={`${menu.name} for ${label}`}
          icon={menu.icon}
          active={menu.active}
          groups={menu.groups}
          bare={phone}
          end={phone && id === "more"}
        />
      );
    const { label: name, icon: Icon, keys } = command[id];
    return (
      <button
        key={id}
        {...common}
        type="button"
        className={styles.tool}
        aria-pressed={PRESSED.includes(id) ? !!state[id] : undefined}
        aria-label={name}
        title={`${name} (${keyText(keys)})`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={run(id)}
      >
        {Icon && <Icon size={18} />}
      </button>
    );
  }

  return (
    <div
      className={styles.bar}
      role="toolbar"
      aria-label={`Formatting for ${label}`}
      aria-disabled={disabled || undefined}
      data-compact={phone || undefined}
      onKeyDown={onKeyDown}
    >
      <div className={styles.tools}>
        {phone && tools.map(render)}
        {(phone ? [] : HALVES).map((groups) => (
          <span key={groups[0][0]} className={styles.half}>
            {groups.map((group) => (
              <span key={group[0]} className={styles.group}>
                {group.map(render)}
              </span>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}

const RichToolbar = memo(RichToolbarInner);
export default RichToolbar;
