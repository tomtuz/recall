// Where a mentor stands by itself: the free part of a page nearest its bottom right corner.
// Read from what the page has drawn, so it works for every theme and window.
type Box = Pick<DOMRect, "left" | "top" | "right" | "bottom">;
/** Something on the page, and how much a mentor should keep off it. */
interface Taken {
  box: Box;
  weight: number;
}

const STEP = 20;
const EDGE = 14;
const FOOT = 76;
const CONTROL = 28;
const DIALOG = 36;
const CARD = 16;
const WORDS = 10;
const BUBBLE = { width: 260, height: 130 };
const CONTROLS =
  "a, button, input, textarea, select, fieldset, [contenteditable='true'], [role='button']";

const lap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const rect = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

const edged = (css: CSSStyleDeclaration) =>
  css.boxShadow !== "none" ||
  Number.parseFloat(css.borderTopWidth) > 0 ||
  Number.parseFloat(css.borderBottomWidth) > 0;

/** Everything on the page a mentor should not cover, each with a weight: open dialogs and controls
 *  most, then cards/rows, then words. */
export function taken(page: Element): Taken[] {
  const all = innerWidth * innerHeight;
  const range = document.createRange();
  const found: Taken[] = [];

  // Keep the mentor clear of open modal dialogs, overlay triggers, and bottom navigation bars
  for (const el of document.querySelectorAll(
    "dialog[open], [data-review] button, [data-tabs], [data-thumb-slot]",
  )) {
    const box = el.getBoundingClientRect();
    if (box.width > 2 && box.height > 2) found.push({ box, weight: DIALOG });
  }

  // counted: it lies in a box that is counted itself
  const look = (el: Element, counted: boolean) => {
    if (el.localName === "svg" || el.hasAttribute("data-mentor")) return;
    let box = el.getBoundingClientRect();
    const small = box.width < 2 || box.height < 2;
    // a row or book out of the window: asking what is in it would make the browser lay it out
    if (!small && (box.bottom <= 0 || box.top >= innerHeight)) return;
    let inside = counted;
    if (!small && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
      if (el.matches(CONTROLS)) found.push({ box, weight: CONTROL });
      else if (
        [...el.childNodes].some((node) => node.nodeType === 3 && (node as Text).data.trim())
      ) {
        range.selectNodeContents(el);
        box = range.getBoundingClientRect();
        found.push({ box, weight: WORDS });
      } else if (
        !counted &&
        box.width * box.height <= all * 0.42 && // more is the page's own ground
        (el.matches("li, article, section, [role='row']") || edged(getComputedStyle(el)))
      ) {
        inside = true;
        found.push({ box, weight: CARD });
      }
    }
    for (const child of el.children) look(child, inside);
  };
  for (const el of page.querySelectorAll("header, main, footer a")) {
    if (el.parentElement?.closest("header, main")) continue; // looked at with that one
    if (el.localName === "a") look(el, false);
    else for (const child of el.children) look(child, false);
  }
  return found;
}

/** Whether pictures or letters still on their way could push the page about. */
export const unsettled = (page: Element) =>
  document.fonts.status === "loading" ||
  [...page.querySelectorAll<HTMLImageElement>("main img")].some(
    (img) => !img.complete && img.getBoundingClientRect().top < innerHeight,
  ) ||
  // a page that is still fading in has nothing to see yet
  [...page.querySelectorAll("main")].some((main) =>
    main
      .getAnimations({ subtree: true })
      .some(
        (a) => a.playState === "running" && Number(a.effect?.getComputedTiming().endTime) < 2000,
      ),
  );

/** Whether it lies on a button or field of ordinary height. */
export const inTheWay = (found: Taken[], body: Box) =>
  found.some(
    ({ box, weight }) => weight >= CONTROL && box.bottom - box.top < 110 && lap(body, box) > 0,
  );

/** Whether a bubble there would lie on a card, a button or words of the page. */
export const covers = (found: Taken[], bubble: Box) =>
  found.some(
    ({ box }) =>
      lap(bubble, box) > 0.02 * (bubble.right - bubble.left) * (bubble.bottom - bubble.top),
  );

export const sideOf = (x: number, width: number) =>
  x + width / 2 > innerWidth / 2 ? "left" : "right";
export const riseOf = (y: number, height: number) =>
  y + height / 2 < BUBBLE.height + EDGE ? "down" : "up";

/** The top for an icon at the left edge: as low as nothing lies there, clear of editor controls
 *  and the bottom-left review trigger. */
export function freeEdge(found: Taken[], width: number, height: number, top = 0) {
  let best: { y: number; cost: number } | null = null;
  for (let y = innerHeight - height - FOOT; y >= top + EDGE; y -= STEP / 2) {
    const body = rect(0, y - 6, width + 6, height + 12);
    const dots = rect(0, y - 14, width + 34, 26); // "a new message", over its shoulder
    let cost = 0.65 * ((innerHeight - y) / innerHeight);
    for (const { box, weight } of found) {
      if (best && cost >= best.cost) break; // it only grows
      const small = weight >= CONTROL && box.bottom - box.top < 110;
      const mult = weight >= DIALOG ? 30 : weight === WORDS ? 20 : small ? 40 : 8;
      cost += (mult * lap(body, box)) / (width * height);
      if (small) cost += (8 * lap(dots, box)) / (width * height);
    }
    if (!best || cost < best.cost) best = { y, cost };
  }
  return best?.y ?? top + EDGE;
}

/** The best left and top for a mentor of this size among `found` (taken). */
export function freeSpot(
  found: Taken[],
  width: number,
  height: number,
  top = 0,
): { x: number; y: number } {
  let best: { x: number; y: number; cost: number } | null = null;
  const [right, bottom] = [innerWidth - width - EDGE, innerHeight - height - EDGE];
  for (let y = bottom; y >= top + EDGE; y -= STEP)
    for (let x = right; x >= EDGE; x -= STEP) {
      const body = rect(x - 10, y - 16, width + 20, height + 24);
      const left = sideOf(x, width) === "left" ? x - BUBBLE.width : x + width;
      const up = riseOf(y, height) === "up";
      const bubble = rect(
        left,
        up ? y + height / 2 - BUBBLE.height : y + height / 2,
        BUBBLE.width,
        BUBBLE.height,
      );
      let cost = (0.45 * (right - x)) / innerWidth + (0.55 * (bottom - y)) / innerHeight;
      for (const { box, weight } of found) {
        if (best && cost >= best.cost) break; // it only grows
        cost += (weight * lap(body, box)) / (width * height);
        cost += (0.18 * weight * lap(bubble, box)) / (BUBBLE.width * BUBBLE.height);
      }
      if (!best || cost < best.cost) best = { x, y, cost };
    }
  return best ?? { x: right, y: bottom };
}
