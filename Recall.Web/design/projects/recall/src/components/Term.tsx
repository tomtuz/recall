import { type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import styles from "./Term.module.css";

/** A word with a short note: it shows on hover, on a tap and with the keyboard. */
export default function Term({ note, children }: { note: string; children: ReactNode }) {
  const id = useId();
  const term = useRef<HTMLSpanElement>(null);
  const word = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const box = tip.current;
    const anchor = word.current;
    if (!open || !box || !anchor) return;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const left = rect.left + (rect.width - box.offsetWidth) / 2;
      const above = rect.top - box.offsetHeight;
      box.style.left = `${Math.max(8, Math.min(left, innerWidth - box.offsetWidth - 8))}px`;
      box.style.top = `${above >= 8 ? above : Math.min(rect.bottom, innerHeight - box.offsetHeight - 8)}px`;
    };
    function dismiss(event: PointerEvent) {
      if (!term.current?.contains(event.target as Node)) setOpen(false);
    }
    function key(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
    box.showPopover();
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", key, true);
    return () => {
      if (box.matches(":popover-open")) box.hidePopover();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);
  return (
    <span
      ref={term}
      className={styles.term}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse" && !word.current?.matches(":focus")) setOpen(false);
      }}
    >
      <button
        type="button"
        ref={word}
        className={styles.word}
        aria-describedby={id}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onClick={(event) => setOpen(event.detail === 0 || !open)}
      >
        {children}
      </button>
      <span ref={tip} id={id} role="tooltip" popover="manual" className={styles.note}>
        {note}
      </span>
    </span>
  );
}
