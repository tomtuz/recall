import { type RefObject, useLayoutEffect } from "react";

/** Keeps the pages beside on the open page's own part of the window. */
export default function useSamePlace(
  root: RefObject<HTMLDivElement | null>,
  on: boolean,
  view: string,
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page may have another header.
  useLayoutEffect(() => {
    const el = root.current;
    const page = el?.parentElement;
    const row = page?.querySelector<HTMLElement>(":scope > nav");
    if (!on || !el || !page || !row) return undefined;
    const place = () => {
      const all = page.getBoundingClientRect();
      const main = page.querySelector("main, [data-stats-space]")?.getBoundingClientRect();
      if (!main) return;
      const foot = row.offsetHeight;
      el.style.setProperty("--beside-top", `${main.top - all.top}px`);
      el.style.setProperty("--beside-foot", `${foot}px`);
      el.style.setProperty("--beside-page", `${all.height}px`);
    };
    // The empty preview layer counts as a layout shift too. Size it before its first paint.
    if (!el.style.length) place();
    // Later pages: told once the browser has laid them out, still before the picture is painted.
    const sizes = new ResizeObserver(place);
    for (const part of [page, row]) sizes.observe(part);
    return () => sizes.disconnect();
  }, [root, on, view]);
}
