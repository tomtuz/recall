import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./CopyButton.module.css";
import { IconCheck, IconClose, IconCopy } from "./Icons.tsx";

type CopyState = "idle" | "done" | "failed";
type CopyButtonProps = {
  label: string;
  text?: () => string;
  copy?: () => Promise<boolean> | boolean;
  done?: number;
  size?: number;
  className?: string;
};

/** Copies something and says so in place: the icon is a tick for a moment (a cross if the
 *  browser refused). `text()` gives the words, or `copy()` does its own copying.
 *  `done` counts copies made elsewhere (a shortcut): each shows the tick too, below zero the cross. */
export default function CopyButton({
  label,
  text,
  copy = undefined,
  done = 0,
  size = 16,
  className = "",
}: CopyButtonProps) {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | number>(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = useCallback((next: CopyState) => {
    setState(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 1600);
  }, []);
  useEffect(() => {
    if (done) show(done > 0 ? "done" : "failed");
  }, [done, show]);
  async function run() {
    let ok = true;
    try {
      if (copy) ok = (await copy()) !== false;
      else if (text) await navigator.clipboard.writeText(text());
      else ok = false;
    } catch {
      ok = false;
    }
    show(ok ? "done" : "failed");
  }
  const Icon = { idle: IconCopy, done: IconCheck, failed: IconClose }[state];
  const said = { idle: "", done: "Copied", failed: "Could not copy" }[state];
  return (
    <button
      type="button"
      className={`${styles.button} ${className}`.trim()}
      data-state={state}
      aria-label={label}
      title={said || label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={run}
    >
      <Icon size={size} />
      <span className={styles.srOnly} role="status">
        {said}
      </span>
    </button>
  );
}
