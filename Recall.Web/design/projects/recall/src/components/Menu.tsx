import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { registerOpenMenu } from "../uiState.ts";
import { IconCheck } from "./Icons.tsx";
import styles from "./Menu.module.css";

const ITEMS = '[role^="menuitem"]';
const GAP = 4; // the popups' CSS gap from their button
const EDGE = 8; // and their scroll-margin: kept off the room's edges

/** The part of the screen a popup may use: the visual viewport below the page's sticky app bar
 *  (--rc-appbar-h, from AppBar; until the page scrolls, the bar sits in the flow above <main>,
 *  so the room starts at main's top), cut by each ancestor that clips; a scroller (a dialog)
 *  also gives up its scroll-padding, which its sticky head and foot cover. Also the room a
 *  scroll could give: `span`, the height the tightest scroller shows, and `floor` (below). */
function roomFor(el: Element) {
  const vv = window.visualViewport;
  const room = vv
    ? {
        left: vv.offsetLeft,
        top: vv.offsetTop,
        right: vv.offsetLeft + vv.width,
        bottom: vv.offsetTop + vv.height,
      }
    : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  let span = room.bottom - room.top;
  let floor = Infinity;
  let scroller = false;
  if (!el.closest("dialog")) {
    const bar = parseFloat(getComputedStyle(el).getPropertyValue("--rc-appbar-h")) || 0;
    span -= bar;
    room.top = Math.max(
      room.top + bar,
      el.closest("main")?.getBoundingClientRect().top ?? -Infinity,
    );
  }
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    const cs = getComputedStyle(a);
    const r = a.getBoundingClientRect();
    if (cs.overflowX !== "visible") {
      room.left = Math.max(room.left, r.left);
      room.right = Math.min(room.right, r.right);
    }
    if (cs.overflowY !== "visible") {
      const [padTop, padBottom] = [
        parseFloat(cs.scrollPaddingTop) || 0,
        parseFloat(cs.scrollPaddingBottom) || 0,
      ];
      room.top = Math.max(room.top, r.top + padTop);
      room.bottom = Math.min(room.bottom, r.bottom - padBottom);
      if (cs.overflowY === "auto" || cs.overflowY === "scroll") {
        span = Math.min(span, a.clientHeight - padTop - padBottom);
        scroller = true;
      } else if (!scroller) {
        // floor: the lowest edge of the boxes that clip but no one scrolls (hidden, clip), whole,
        // below the fold too, at their padding box. A hidden box with the popup inside has nothing to
        // scroll; one that overflows already could be scrolled, so then no scroll. A box outside a
        // scroller only has to hold that scroller, which brings the popup into its own view.
        const overflows = cs.overflowY === "hidden" && a.scrollHeight > a.clientHeight + 1;
        floor = Math.min(
          floor,
          overflows ? -Infinity : r.top + a.clientTop + a.clientHeight - padBottom,
        );
      }
    }
    if (a.matches(":modal")) break; // a modal dialog is in the top layer: nothing above it clips
  }
  return {
    left: room.left + EDGE,
    top: room.top + EDGE,
    right: room.right - EDGE,
    bottom: room.bottom - EDGE,
    span: span - 2 * EDGE,
    floor,
  };
}

/** Keeps an open popup (Menu, ToolMenu, the image options) in its room, measured as it opens: at
 *  its aligned edge, else the button's other edge, else shifted in; below its button, else above
 *  it, else below with the page or dialog scrolled to show both where a scroll can (the popup
 *  fits inside the boxes that clip but never scroll, so they stay put, and both fit the
 *  scroller's view), else on the roomier side, scrolling inside. */
export function usePopupPlace(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  popupRef: RefObject<HTMLElement | null>,
  preferAbove = false,
) {
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const popup = popupRef.current;
    if (!open || !anchor || !popup) return undefined;
    const room = roomFor(anchor);
    const a = anchor.getBoundingClientRect();
    const p = popup.getBoundingClientRect();
    const width = Math.min(p.width, room.right - room.left);
    const end = Math.abs(p.right - a.right) < 1 && Math.abs(p.left - a.left) >= 1;
    const at = end ? a.right - width : p.left;
    const fits = (x: number) => x >= room.left - 0.5 && x + width <= room.right + 0.5;
    const x = preferAbove
      ? Math.min(Math.max(a.left + (a.width - width) / 2, room.left), room.right - width)
      : ([at, end ? a.left : a.right - width].find(fits) ??
        Math.min(Math.max(at, room.left), room.right - width));
    if (width < p.width) popup.style.maxWidth = `${width}px`;
    if (x !== at) popup.style.translate = `${Math.round(x - at)}px 0`;
    const below = room.bottom - (a.bottom + GAP);
    const above = a.top - GAP - room.top;
    const scrolls =
      a.bottom + GAP + p.height <= room.floor && a.height + GAP + p.height <= room.span;
    // A footer menu must not scroll the deck to make space underneath the trigger.
    if (preferAbove && above > 0) {
      popup.dataset.side = "above";
      Object.assign(popup.style, { maxHeight: `${above}px`, overflowY: "auto" });
    } else if (p.height > below && p.height <= above) popup.dataset.side = "above";
    else if (p.height > below && scrolls) {
      popup.getAnimations().forEach((animation) => {
        animation.finish(); // a drop-in's offset would skew the scroll
      });
      popup.scrollIntoView({ block: "nearest" });
    } else if (p.height > below) {
      if (above > below) popup.dataset.side = "above";
      Object.assign(popup.style, { maxHeight: `${Math.max(above, below)}px`, overflowY: "auto" });
    }
    return () => {
      popup.removeAttribute("data-side");
      Object.assign(popup.style, { maxWidth: "", translate: "", maxHeight: "", overflowY: "" });
    };
  }, [open, anchorRef, popupRef, preferAbove]);
}

export type MenuItem = {
  keepOpen?: boolean;
  deckGroup?: "details" | "ai";
  label?: string;
  icon?: ReactNode;
  onSelect?: () => void;
  href?: string;
  tone?: string;
  checked?: boolean;
  current?: boolean;
  after?: ReactNode;
  haspopup?: "dialog" | "menu";
  separator?: boolean;
  group?: string;
  options?: Array<{
    label: string;
    icon?: ReactNode;
    checked?: boolean;
    onSelect?: () => void;
  }>;
};

type MenuProps = {
  label: string;
  trigger: ReactNode;
  items: MenuItem[];
  align?: "start" | "end" | "beside";
  triggerClassName?: string;
  preferAbove?: boolean;
  /** true for a change of address that is not a reason to close */
  stays?: () => boolean;
  onOpen?: () => void;
  variant?: string;
  preview?: boolean;
};

/** Menu button (APG): Enter/Space/ArrowDown opens and focuses the first item, arrows move,
 *  Escape closes and returns focus, Tab or an outside click closes.
 *  items: { label, icon?, onSelect?, href?, tone?: 'danger', checked? (a radio choice), current?
 *  (the page you are on), after? (a trailing badge) }, { separator: true }, or
 *  { group, options: [{ label, icon, checked, onSelect }] }: a row of icon choices that keeps
 *  the menu open, so a theme can be tried and compared (Left/Right move along it).
 *  `preview` draws the list open without taking the focus (the gallery). */
export default function Menu({
  label,
  trigger,
  items,
  align = "end",
  triggerClassName = "",
  preferAbove = false,
  stays = undefined,
  onOpen,
  variant = "ghost",
  preview = false,
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const shown = open || preview;
  // closed but still fading: inert, so focus and clicks already belong to the page
  const [leaving, setLeaving] = useState(false);
  const drawn = shown || leaving;
  const root = useRef<HTMLDivElement | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const id = useId();
  usePopupPlace((open || leaving) && !preview, root, list, preferAbove);
  const entering = useRef(false);
  useLayoutEffect(() => {
    if (open && entering.current) {
      list.current?.querySelector<HTMLElement>(ITEMS)?.focus();
    }
    entering.current = false;
  });

  const shut = useCallback(() => {
    setLeaving(true);
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const releaseMenu = preview ? undefined : registerOpenMenu();
    list.current?.querySelector<HTMLElement>(ITEMS)?.focus();
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) shut();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        shut();
        button.current?.focus();
      }
    };
    const onNavigate = () => !stays?.() && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("hashchange", onNavigate);
    window.addEventListener("popstate", onNavigate);
    return () => {
      releaseMenu?.();
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("hashchange", onNavigate);
      window.removeEventListener("popstate", onNavigate);
    };
  }, [open, shut, preview, stays]);

  // Tab leaves at once, as the focus walks on from where the list stood
  function close(refocus = true) {
    if (refocus) {
      shut();
      button.current?.focus();
    } else setOpen(false);
  }

  function onMenuKey(event: ReactKeyboardEvent) {
    const nodes = [...(list.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    const at = nodes.indexOf(document.activeElement as HTMLElement);
    const inRow = document.activeElement?.closest('[role="group"]');
    const keys: Record<string, number> = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      Home: 0,
      End: nodes.length - 1,
      ...(inRow && { ArrowRight: at + 1, ArrowLeft: at - 1 }),
    };
    const move = keys[event.key];
    if (move !== undefined) {
      event.preventDefault();
      nodes[(move + nodes.length) % nodes.length]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") close(false);
  }

  return (
    <div className={styles.menu} data-preview={preview || undefined} ref={root}>
      <button
        ref={button}
        type="button"
        className={`${styles.trigger} ${triggerClassName}`.trim()}
        data-variant={variant}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={shown}
        aria-controls={shown ? id : undefined}
        onClick={() => {
          if (open) return shut();
          onOpen?.();
          setLeaving(false);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            onOpen?.();
            setLeaving(false);
            setOpen(true);
          }
        }}
      >
        {trigger}
      </button>
      {drawn && (
        <div
          ref={list}
          id={id}
          role="menu"
          aria-label={label}
          className={styles.list}
          data-align={align}
          data-preview={preview || undefined}
          data-leaving={!shown || undefined}
          inert={!shown}
          aria-hidden={!shown || undefined}
          onAnimationEnd={(event) => {
            if (!shown && event.target === list.current) setLeaving(false);
          }}
          onKeyDown={onMenuKey}
        >
          {items.map((item, i) => {
            if (item.separator) {
              const before = items
                .slice(0, i)
                .reverse()
                .find((entry) => !entry.separator);
              const after = items.slice(i + 1).find((entry) => !entry.separator);
              const identity = (entry?: MenuItem) =>
                entry?.group ?? entry?.label ?? entry?.href ?? "";
              return (
                <hr
                  key={`separator:${identity(before)}:${identity(after)}`}
                  className={styles.separator}
                />
              );
            }
            if (item.group) {
              return (
                // biome-ignore lint/a11y/useSemanticElements: A menu group of menuitemradio options follows the ARIA menu pattern and cannot be represented by a fieldset.
                <div key={item.group} role="group" aria-label={item.group} className={styles.group}>
                  <span className={styles.groupLabel} aria-hidden="true">
                    {item.group}
                  </span>
                  <span className={styles.options}>
                    {item.options?.map((option) => (
                      <button
                        key={option.label}
                        type="button"
                        role="menuitemradio"
                        aria-checked={option.checked}
                        aria-label={option.label}
                        title={option.label}
                        tabIndex={-1}
                        className={styles.option}
                        onClick={() => option.onSelect?.()}
                      >
                        {option.icon}
                      </button>
                    ))}
                  </span>
                </div>
              );
            }
            const Tag = item.href ? "a" : "button";
            return (
              <Tag
                key={item.label}
                role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={item.checked}
                aria-current={item.current ? "page" : undefined}
                aria-haspopup={item.href ? undefined : item.haspopup}
                tabIndex={-1}
                href={item.href}
                type={item.href ? undefined : "button"}
                className={styles.item}
                data-tone={item.tone}
                onClick={() => {
                  if (item.keepOpen) entering.current = true;
                  else close();
                  item.onSelect?.();
                }}
              >
                {item.icon && <span className={styles.icon}>{item.icon}</span>}
                <span className={styles.label}>{item.label}</span>
                {item.after}
                {item.checked && <IconCheck className={styles.check} />}
              </Tag>
            );
          })}
        </div>
      )}
    </div>
  );
}
