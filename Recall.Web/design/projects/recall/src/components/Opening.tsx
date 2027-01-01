import { useLayoutEffect, useRef } from "react";
import styles from "./Opening.module.css";

type OpeningProps = {
  /** covers the page in the ground this theme will have; without it, only the mark */
  scheme?: string;
};

// The page's own file (index.html) draws the same mark before any script runs, and one part hands it
// to the next while the opening goes on: each goes on turning where the one before it was.
const drawn = globalThis.document
  ?.querySelector("[data-opening]")
  ?.getAnimations({ subtree: true })[0];
let began = drawn?.startTime ?? null;
let left = drawn ? Number(document.timeline.currentTime) : Number.NEGATIVE_INFINITY;
const HANDED_ON_MS = 1500;

/** While Recall itself or its data arrives: a thin gilded ring that turns. It comes after a moment, so
 *  a quick opening shows none; with less motion asked for, it stands still. */
export default function Opening({ scheme }: OpeningProps) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const now = () => Number(document.timeline.currentTime);
    if (began === null || now() - left > HANDED_ON_MS) began = now();
    for (const one of root.current?.getAnimations({ subtree: true }) ?? []) one.startTime = began;
    return () => {
      left = now();
    };
  }, []);
  return (
    <div
      ref={root}
      className={styles.opening}
      data-scheme={scheme}
      role="status"
      aria-busy="true"
      aria-label="Loading Recall"
    >
      <span className={styles.mark} aria-hidden="true">
        <span className={styles.ring} />
      </span>
    </div>
  );
}
