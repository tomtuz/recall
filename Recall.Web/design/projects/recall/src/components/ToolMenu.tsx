import {
  type ComponentType,
  type FocusEventHandler,
  forwardRef,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { keyText } from "../editor/keys.ts";
import { registerOpenMenu } from "../uiState.ts";
import { IconCheck, IconChevronDown } from "./Icons.tsx";
import { usePopupPlace } from "./Menu.tsx";
import styles from "./ToolMenu.module.css";

export type ToolMenuItem = {
  id: string;
  label: string;
  run: () => void;
  checked?: boolean;
  icon?: ComponentType<{ size?: number }>;
  keys?: string;
  sample?: string;
  short?: string;
  disabled?: boolean;
};

export type ToolMenuGroup = {
  label: string;
  row?: boolean;
  items: ToolMenuItem[];
};

type ToolMenuProps = {
  label: string;
  icon?: ReactNode;
  groups: ToolMenuGroup[];
  note?: string;
  active?: boolean;
  end?: boolean;
  disabled?: boolean;
  tabIndex?: number;
  onFocus?: FocusEventHandler;
  className?: string;
  preview?: boolean;
  bare?: boolean;
};

/** A toolbar dropdown (APG menu button). Items with `checked` are choices (menuitemradio), the
 *  others are actions; each may show its icon and its shortcut. Arrow keys move, Enter/Space
 *  choose, Escape closes and returns to the button. Items never take the mouse focus, so the
 *  editor keeps its selection while one is applied.
 *  groups: [{ label, items: [{ id, label, run, checked?, icon?, keys?, sample?, disabled? }] }];
 *  a group with `row` is one line of keys (an icon or a `short` word each), its name before them.
 *  `bare` leaves the arrow off the button. `note` is a line of help under them; `end` hangs the menu from the button's right edge;
 *  `active` marks the button (the caret stands in such a thing); `preview` draws the menu open
 *  without taking the focus (the gallery). */
const ToolMenu = forwardRef<HTMLButtonElement, ToolMenuProps>(function ToolMenu(
  {
    label,
    icon,
    groups,
    note = "",
    active = false,
    end = false,
    disabled = false,
    tabIndex,
    onFocus,
    className = "",
    preview = false,
    bare = false,
  },
  ref,
) {
  const [open, setOpen] = useState(false);
  const shown = open || preview;
  const root = useRef<HTMLSpanElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);
  const pressed = useRef(false); // opened by a press, not by a key
  const id = useId();
  usePopupPlace(open && !preview, root, menu);

  useEffect(() => {
    if (!open) return undefined;
    const releaseMenu = preview ? undefined : registerOpenMenu();
    const list = [
      ...(menu.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"], [role="menuitemradio"]',
      ) ?? []),
    ];
    // under a finger the text keeps the focus, or the screen keyboard would go and come back
    if (!pressed.current || !matchMedia("(pointer: coarse)").matches)
      (list.find((el) => el.getAttribute("aria-checked") === "true") ?? list[0])?.focus();
    const away = (event: PointerEvent) =>
      !root.current?.contains(event.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => {
      releaseMenu?.();
      document.removeEventListener("pointerdown", away);
    };
  }, [open, preview]);

  function close(refocus = true) {
    setOpen(false);
    if (refocus) button.current?.focus();
  }

  function onMenuKey(event: KeyboardEvent) {
    const list = [
      ...(menu.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled)',
      ) ?? []),
    ];
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const move = (
      {
        ArrowDown: at + 1,
        ArrowUp: at - 1,
        Home: 0,
        End: list.length - 1,
        ...(document.activeElement?.closest("[data-row]") && {
          ArrowRight: at + 1,
          ArrowLeft: at - 1,
        }),
      } as Record<string, number>
    )[event.key];
    if (move !== undefined) list[(move + list.length) % list.length]?.focus();
    else if (event.key === "Escape") close();
    else if (event.key === "Tab") return close(false);
    else return undefined;
    event.preventDefault();
    event.stopPropagation(); // the toolbar's own arrow keys must not move while the menu is open
    return undefined;
  }

  return (
    <span ref={root} className={`${styles.root} ${className}`.trim()}>
      <button
        ref={(el) => {
          button.current = el;
          if (typeof ref === "function") ref(el);
          else if (ref) ref.current = el;
        }}
        type="button"
        className={styles.trigger}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={shown}
        aria-controls={shown ? id : undefined}
        data-active={active || undefined}
        tabIndex={tabIndex}
        disabled={disabled}
        onFocus={onFocus}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          pressed.current = event.detail > 0;
          setOpen((v) => !v);
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          event.stopPropagation();
          pressed.current = false;
          setOpen(true);
        }}
      >
        {icon}
        {!bare && <IconChevronDown size={12} />}
      </button>
      {shown && (
        <div
          ref={menu}
          id={id}
          className={styles.menu}
          data-end={end || undefined}
          role="menu"
          aria-label={label}
          aria-describedby={note ? `${id}-note` : undefined}
          onKeyDown={onMenuKey}
        >
          {groups.map((group) => (
            // biome-ignore lint/a11y/useSemanticElements: Menu choices need an ARIA menu group for the established arrow-key interaction.
            <div
              key={group.label}
              className={styles.group}
              data-row={group.row || undefined}
              role="group"
              aria-label={group.label}
            >
              {(group.row || group.items.length > 1) && (
                <span className={styles.heading} aria-hidden="true">
                  {group.label}
                </span>
              )}
              {group.items.map((item) => {
                const choice = item.checked !== undefined;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    {...(choice
                      ? { role: "menuitemradio", "aria-checked": item.checked }
                      : { role: "menuitem" })}
                    className={styles.item}
                    aria-label={group.row ? item.label : undefined}
                    title={group.row ? item.label : undefined}
                    tabIndex={-1}
                    disabled={item.disabled}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setOpen(false);
                      item.run();
                    }}
                  >
                    {choice && !group.row && (
                      <span className={styles.mark} aria-hidden="true">
                        {item.checked && <IconCheck size={14} />}
                      </span>
                    )}
                    {Icon && <Icon size={group.row ? 18 : 16} />}
                    {!(group.row && Icon) && (
                      <span className={styles.text} data-sample={item.sample}>
                        {(group.row && item.short) || item.label}
                      </span>
                    )}
                    {item.keys && !group.row && (
                      <span className={styles.keys}>{keyText(item.keys)}</span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
          {note && (
            <p id={`${id}-note`} className={styles.note} aria-hidden="true">
              {note}
            </p>
          )}
        </div>
      )}
    </span>
  );
});

export default ToolMenu;
