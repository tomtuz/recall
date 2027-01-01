import { flushSync } from "react-dom";

/** Runs `change` (a state change that repaints the whole page: a theme, a font pair) as a soft
 *  cross-fade of the old picture into the new one, where the browser can and motion is welcome. */
export default function softly(change: () => void): void {
  const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // A root view-transition over an open modal snapshots and blends the backdrop through the sheet.
  const modalOpen = Boolean(document.querySelector("dialog:modal"));
  if (!document.startViewTransition || document.hidden || still || modalOpen) change();
  // `ready` rejects when a next change skips this fade; an error in `change` still surfaces, through
  // `updateCallbackDone`
  else document.startViewTransition(() => flushSync(change)).ready.catch(() => {});
}
