import { useContext, useId, useLayoutEffect, useRef } from "react";
import styles from "./Dialog.module.css";
import { DialogInline } from "./dialogInline.ts";
import IconButton from "./IconButton.tsx";
import { IconClose } from "./Icons.tsx";
import useModalDialog from "./useModalDialog.ts";
import useSheetDrag from "./useSheetDrag.ts";

const MOST = 250; // elements: copying a larger dialog stalls mobile GPUs

/** Leaves a picture of a closing dialog to fade out on the top layer. The dialog itself is gone
 *  at once, so focus and clicks never wait. Skipped on phone viewports and image-heavy dialogs
 *  where cloning allocates duplicate GPU tiles and stalls frame presentation. */
function fadeAway(node: HTMLDialogElement) {
  if (
    matchMedia("(max-width: 40rem), (max-height: 30rem)").matches ||
    node.getElementsByTagName("*").length > MOST ||
    node.querySelectorAll("img").length >= 6
  )
    return;
  const { left, top, width, height } = node.getBoundingClientRect();
  const scroller = node.querySelector<HTMLElement>(":scope > [data-sheet]");
  const scrolled = (scroller ?? node).scrollTop;
  const parent = node.parentNode;
  // a dialog too, so it keeps every colour a theme gives to dialogs
  const ghost = document.createElement("dialog");
  // toasts and the review box shown in it go on, back on the page
  const own = [...node.children].filter((child) => !child.matches("[data-toasts], [data-review]"));
  ghost.append(...own.map((child) => child.cloneNode(true)));
  for (const el of ghost.querySelectorAll("[id]")) el.removeAttribute("id");
  ghost.className = `${node.className} ${styles.ghost}`;
  Object.assign(ghost.dataset, node.dataset);
  ghost.dataset.ghost = "";
  Object.assign(ghost.style, {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`,
  });
  ghost.popover = "manual";
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  const remove = () => ghost.remove();
  ghost.addEventListener("animationend", (event) => {
    if (event.target === ghost) remove();
  });
  ghost.addEventListener("animationcancel", remove);
  queueMicrotask(() => {
    if (node.isConnected || !parent?.isConnected || !ghost.showPopover) return;
    parent.append(ghost);
    ghost.showPopover();
    (ghost.querySelector<HTMLElement>(":scope > [data-sheet]") ?? ghost).scrollTop = scrolled;
    setTimeout(remove, 320);
  });
}

type DialogProps = {
  open?: boolean;
  title: React.ReactNode;
  description?: React.ReactNode;
  onRequestClose: (reason?: string) => void;
  size?: "sm" | "md" | "lg" | string;
  footer?: React.ReactNode;
  hideTitle?: boolean;
  fill?: "scroll" | "fit";
  tall?: boolean;
  pullFromBody?: boolean;
  onTall?: (tall: boolean) => void;
  className?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLDialogElement>;
  children?: React.ReactNode;
};

/** Modal built on native <dialog>: the browser makes the rest of the page inert and
 *  keeps focus inside. Every dismissal (Escape, backdrop, close button) goes through
 *  `onRequestClose(reason)` so a dirty form can decide; the parent unmounts or sets open=false.
 *  Focus: an element with data-autofocus inside, else the dialog itself; restored on close.
 *  size: sm (confirm) · md (forms) · lg (viewer/editor). `onKeyDown` sees every key in the dialog.
 *  fill: one height whatever is in it, on a phone nearly the whole screen; "scroll": longer content
 *  scrolls the dialog, "fit": the content fits itself in.
 *  On a phone its title row is a handle: pulled down it closes, and so does its content once that
 *  is at its top (`pullFromBody` off: only the row). With `onTall` it can also be pulled up
 *  to stand tall (`data-tall`, whose height its own class gives); `tall`: it opens so.
 *  Inside DialogInline it draws in place instead: open, not modal, focus left where it is. */
export default function Dialog({
  open = true,
  title,
  description,
  onRequestClose,
  size = "md",
  footer = null,
  hideTitle = false,
  fill = undefined,
  tall = false,
  pullFromBody = true,
  onTall = undefined,
  className = "",
  onKeyDown = undefined,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const head = useRef<HTMLElement | null>(null);
  const foot = useRef<HTMLElement | null>(null);
  const inline = useContext(DialogInline);
  const titleId = useId();
  const descId = useId();
  const latestClose = useRef(onRequestClose);
  const beside = useRef(false); // the press began and ended beside the window, not on its text
  useLayoutEffect(() => {
    latestClose.current = onRequestClose;
  });

  // Set initial height state and clear any closing ghost before showModal() lays out the dialog.
  // biome-ignore lint/correctness/useExhaustiveDependencies: tall is only applied on open; useSheetDrag owns it afterwards.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || inline || !dialog) return undefined;
    for (const ghost of document.querySelectorAll("dialog[data-ghost]")) ghost.remove();
    dialog.toggleAttribute("data-tall", tall);
    return undefined;
  }, [open, inline]);

  // before useModalDialog's cleanup: the dialog is still on screen to be measured
  useLayoutEffect(() => {
    const node = ref.current;
    if (!open || inline || !node) return undefined;
    return () => fadeAway(node);
  }, [open, inline]);

  // Open/close lifecycle is independent of callback identity: rerenders never refocus.
  useModalDialog(ref, open && !inline);

  useSheetDrag(ref, head, {
    on: open && !inline,
    body: pullFromBody,
    onClose: () => latestClose.current?.("pull"),
    onTall,
  });

  // The sticky head and foot cover the scroller's edges: their heights as its scroll-padding keep
  // whatever is scrolled into view (a focused field, RichField's caret, a menu) clear of them.
  const hasFooter = Boolean(footer);
  useLayoutEffect(() => {
    if (!open) return undefined;
    const dialog = ref.current;
    if (!dialog) return undefined;
    const viewport = window.visualViewport;
    let lastVh = dialog.style.getPropertyValue("--keyboard-height");
    let lastVt = dialog.style.getPropertyValue("--keyboard-top");
    const fit = () => {
      if (viewport?.scale !== 1) return;
      const shrunk = viewport.height < window.innerHeight - 1 || viewport.offsetTop > 0;
      const vh = shrunk ? `${viewport.height}px` : "";
      const vt = shrunk ? `${viewport.offsetTop}px` : "";
      if (vh !== lastVh) {
        lastVh = vh;
        if (vh) dialog.style.setProperty("--keyboard-height", vh);
        else dialog.style.removeProperty("--keyboard-height");
      }
      if (vt !== lastVt) {
        lastVt = vt;
        if (vt) dialog.style.setProperty("--keyboard-top", vt);
        else dialog.style.removeProperty("--keyboard-top");
      }
    };
    fit(); // the keyboard may be open already
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    const footerElement = hasFooter ? foot.current : null;
    let lastHead = "";
    let lastFoot = "";
    const measure = () => {
      const nextHead = `${head.current?.offsetHeight ?? 0}px`;
      const nextFoot = `${footerElement?.offsetHeight ?? 0}px`;
      if (nextHead !== lastHead) {
        lastHead = nextHead;
        dialog.style.setProperty("--dialog-head", nextHead);
      }
      if (nextFoot !== lastFoot) {
        lastFoot = nextFoot;
        dialog.style.setProperty("--dialog-foot", nextFoot);
      }
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    [head.current, footerElement].forEach((el) => {
      if (el) observer?.observe(el);
    });
    return () => {
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      observer?.disconnect();
    };
  }, [open, hasFooter]);

  if (!open) return null;
  return (
    <dialog
      data-visit-part="dialog"
      ref={ref}
      className={`${styles.dialog} ${className}`.trim()}
      data-size={size}
      data-fill={inline ? undefined : fill}
      data-inline={inline || undefined}
      open={inline || undefined}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        // React hands on a cancel from a window (or a file chooser) opened inside this one
        if (event.target !== ref.current) return;
        event.preventDefault();
        latestClose.current?.("escape");
      }}
      onPointerDown={(event) => {
        beside.current = event.target === ref.current;
      }}
      onPointerUp={(event) => {
        if (event.target !== ref.current) beside.current = false;
      }}
      onClick={(event) => {
        const dismissed = beside.current && event.target === ref.current;
        beside.current = false;
        // the second click of a double click that opened it is not a dismissal
        if (dismissed && event.detail < 2) latestClose.current?.("backdrop");
      }}
    >
      <div className={styles.sheet} data-sheet="">
        <header ref={head} className={styles.head} data-hidden={hideTitle ? "true" : undefined}>
          <div className={hideTitle ? styles.srOnly : styles.titles}>
            <h2 id={titleId} className={styles.title}>
              {title}
            </h2>
            {description && (
              <p id={descId} className={styles.description}>
                {description}
              </p>
            )}
          </div>
          <IconButton
            label="Close"
            icon={<IconClose />}
            onClick={() => latestClose.current?.("button")}
          />
        </header>
        <div className={styles.body}>{children}</div>
        {footer && (
          <footer ref={foot} className={styles.foot}>
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  );
}
