import { useEffect, useRef } from "react";
import { cameIn, comingIn } from "../cameIn.ts";
import styles from "./SkipLink.module.css";

const TARGET = "recall-main";
const LATE = 4000; // ms a page loaded on demand has to bring its heading
const TAKEN = "input, textarea, [contenteditable], dialog";

const mainOf = (root: Element) =>
  Array.from(root.querySelectorAll<HTMLElement>("main")).find(
    (el) => !el.closest("[data-beside]") && !el.hasAttribute("aria-busy"),
  );

const titleFor = (heading: HTMLElement | null) => {
  const raw = (heading?.innerText || heading?.textContent || "").trim().replace(/\s+/g, " ");
  if (!raw) return "Recall";
  const cut = raw.length > 56 ? `${raw.slice(0, 55).trimEnd()}…` : raw;
  return `${cut} · Recall`;
};

type SkipLinkProps = {
  /** The address of the page; another one moves the focus to that page's heading. */
  at: string;
  /** Who is logged in; somebody who has just come in also hears that heading. */
  who?: string | number;
  /** The page takes the focus itself (a card to study, a card to write). */
  own?: boolean;
  preview?: boolean;
};

/** The way past the header, first in the page: "Skip to content" for the keyboard, and after a
 *  change of page the focus on its heading, so a screen reader says where the reader is. */
export default function SkipLink({ at, who, own = false, preview = false }: SkipLinkProps) {
  const link = useRef<HTMLAnchorElement | null>(null);
  const last = useRef(at);
  const assigned = useRef<HTMLElement | null>(null);
  const prevTitle = useRef<string | null>(null);
  const page = () => link.current?.parentElement;

  const assign = (root: Element) => {
    const active = mainOf(root);
    if (assigned.current && assigned.current !== active) {
      if (assigned.current.id === TARGET) assigned.current.removeAttribute("id");
      assigned.current = null;
    }
    if (active && !active.id) {
      active.id = TARGET;
      assigned.current = active;
    }
    return active;
  };

  // Single short-lived observer: waits only until the active <main> (and heading on nav) arrives.
  // biome-ignore lint/correctness/useExhaustiveDependencies: assign uses only refs and DOM helpers; who starts it again.
  useEffect(() => {
    const moved = last.current !== at || cameIn();
    last.current = at;
    const root = link.current?.parentElement;
    if (preview || !root) return undefined;
    const apply = () => {
      const main = assign(root);
      if (!main) return false;
      const heading = main.querySelector<HTMLElement>("h1");
      if (heading) {
        if (prevTitle.current === null) prevTitle.current = document.title;
        // studio-allow-global: document.title reflects the active Recall view and is restored on unmount
        document.title = titleFor(heading);
      }
      if (!moved || own) return Boolean(heading);
      const held = document.activeElement?.closest(TAKEN);
      if (held && root.contains(held)) return true;
      if (!heading) return false;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      comingIn(false);
      return true;
    };
    let late: ReturnType<typeof setTimeout> | undefined;
    const arrival = new MutationObserver(() => apply() && arrival.disconnect());
    const wait = () => {
      arrival.observe(root, { childList: true, subtree: true });
      late = setTimeout(() => arrival.disconnect(), LATE);
    };
    // a heading's words and its focus need the page laid out: told once the browser has done so
    const laid = new ResizeObserver(() => {
      laid.disconnect();
      if (!apply()) wait();
    });
    const main = assign(root);
    if (main?.querySelector("h1")) laid.observe(main);
    else if (!apply()) wait();
    return () => {
      clearTimeout(late);
      laid.disconnect();
      arrival.disconnect();
    };
  }, [at, who, own, preview]);

  // Clear any id we assigned and restore document.title when SkipLink itself unmounts.
  useEffect(
    () => () => {
      if (assigned.current?.id === TARGET) assigned.current.removeAttribute("id");
      assigned.current = null;
      if (prevTitle.current !== null) {
        // studio-allow-global: restore previous document.title on unmount
        document.title = prevTitle.current;
        prevTitle.current = null;
      }
    },
    [],
  );

  return (
    <a
      ref={link}
      className={styles.skip}
      data-preview={preview || undefined}
      href={`#${TARGET}`}
      onFocus={() => {
        const root = page();
        if (!preview && root) assign(root);
      }}
      onClick={(event) => {
        event.preventDefault();
        const root = page();
        const main = root && (preview ? mainOf(root) : assign(root));
        if (!main) return;
        main.tabIndex = -1;
        main.style.outline = "none";
        main.focus({ preventScroll: true });
      }}
    >
      Skip to content
    </a>
  );
}
