import {
  type ComponentType,
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { EditorCommand } from "../editor/commands.ts";
import { keyText } from "../editor/keys.ts";
import styles from "./SlashMenu.module.css";

const GAP = 6;

export type SlashMenuItem = {
  id: string;
  label: string;
  icon?: ComponentType<{ size?: number }>;
  keys?: string;
  apart?: boolean;
  run?: EditorCommand["run"];
};

export type SlashMenuHandle = {
  onKey: (event: KeyboardEvent) => boolean;
};

type SlashMenuProps = {
  id?: string;
  items: SlashMenuItem[];
  at?: { left: number; top: number; bottom: number };
  field?: HTMLElement | null;
  onPick: (item: SlashMenuItem) => void;
  onClose: () => void;
  label?: string;
  start?: number;
  spelling?: boolean;
  preview?: boolean;
};

/** What "/" on an empty line offers: everything that can be put into a card, narrowed by the
 *  letters that follow. The caret stays in the text, so the field hands its keys to `onKey`
 *  (true when the menu used one). It is drawn on the top layer: nothing clips it. `at` is the
 *  caret's place on screen; `preview` draws it in place (the gallery). SpellMenu is the same list
 *  for corrections: `start` -1 marks nothing until an arrow key or the pointer does. */
const SlashMenu = forwardRef<SlashMenuHandle, SlashMenuProps>(function SlashMenu(
  {
    id,
    items,
    at,
    field,
    onPick,
    onClose,
    label = "Insert",
    start = 0,
    spelling = false,
    preview = false,
  },
  ref,
) {
  const [picked, setPicked] = useState(start);
  const box = useRef<HTMLDivElement | null>(null);
  const current = Math.min(picked, items.length - 1);

  useImperativeHandle(ref, () => ({
    onKey(event: KeyboardEvent) {
      const step = ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number>)[event.key];
      const from = current < 0 && step < 0 ? 0 : current;
      if (step) setPicked((from + step + items.length) % items.length);
      else if (event.key === "Enter" || event.key === "Tab") {
        if (current >= 0) onPick(items[current]);
        else onClose();
      } else if (event.key === "Escape") onClose();
      else return false;
      return true;
    },
  }));

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || preview || !at) return;
    if (!el.matches(":popover-open")) el.showPopover();
    const { width, height } = el.getBoundingClientRect();
    const below = at.bottom + GAP + height <= window.innerHeight;
    el.style.left = `${Math.max(GAP, Math.min(at.left, window.innerWidth - width - GAP))}px`;
    el.style.top = `${below ? at.bottom + GAP : Math.max(GAP, at.top - GAP - height)}px`;
  });
  // the caret stays in `field`: a screen reader hears the marked row through it
  const marked = current >= 0 ? `${id}-${items[current].id}` : null;
  useLayoutEffect(() => {
    if (!field || !id) return undefined;
    field.setAttribute("aria-haspopup", "listbox");
    field.setAttribute("aria-controls", id);
    if (marked) field.setAttribute("aria-activedescendant", marked);
    return () => {
      for (const name of ["haspopup", "controls", "activedescendant"])
        field.removeAttribute(`aria-${name}`);
    };
  }, [field, id, marked]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolls only when another row is marked
  useLayoutEffect(() => {
    if (preview) return;
    box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [current, preview]);

  return (
    <div
      ref={box}
      id={id}
      className={styles.menu}
      role="listbox"
      aria-label={label}
      popover={preview ? undefined : "manual"}
      data-preview={preview || undefined}
      data-spell-menu={spelling || undefined}
    >
      {items.map((item, i) => {
        const Icon = item.icon;
        return (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the caret stays in the text; the field passes its keys to onKey
          <div
            key={item.id}
            id={`${id}-${item.id}`}
            role="option"
            tabIndex={-1}
            aria-selected={i === current}
            className={styles.item}
            data-apart={item.apart || undefined}
            onMouseDown={(event) => event.preventDefault()}
            onMouseMove={() => i !== current && setPicked(i)}
            onClick={() => onPick(item)}
          >
            {Icon && <Icon size={18} />}
            <span>{item.label}</span>
            {item.keys && <span className={styles.keys}>{keyText(item.keys)}</span>}
          </div>
        );
      })}
    </div>
  );
});

export default SlashMenu;
