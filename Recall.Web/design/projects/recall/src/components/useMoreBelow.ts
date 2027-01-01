import { type RefObject, useEffect, useLayoutEffect, useState } from "react";

let touch: MediaQueryList | undefined; // asked for several times a card

/** On a phone a box that can scroll gets graphics layers of its own, stacked again in every frame of
 *  a swipe. Text that fits needs none. A mouse keeps "auto": its scrollbar may have room reserved. */
function fit(box: HTMLElement) {
  const long = box.scrollHeight > box.clientHeight || box.scrollWidth > box.clientWidth;
  touch ??= matchMedia("(pointer: coarse)");
  const next = long || !touch.matches ? "" : "clip";
  if (box.style.overflow !== next) box.style.overflow = next;
}

const SHORT_VARS = ["--short-pad-t", "--short-pad-b", "--short-rule-gap", "--short-label-gap"];

function clearShortAir(box: HTMLElement) {
  for (const name of SHORT_VARS) box.style.removeProperty(name);
}

/** Gives leftover vertical height back as air on short, wide screens when both sides fit. */
function breatheShortCard(box: HTMLElement) {
  clearShortAir(box);
  if (!matchMedia("(max-height: 30rem)").matches) return;
  const content = box.firstElementChild as HTMLElement | null;
  if (!content) return;
  const free = Math.floor(box.clientHeight - content.offsetHeight - 2);
  if (free <= 2) return;
  const take = (want: number, left: number) => Math.min(want, Math.max(0, left));
  let left = free;
  const ruleAdd = take(12, Math.floor(left / 2)); // applies top and bottom
  left -= ruleAdd * 2;
  const padT = take(10, left);
  left -= padT;
  const padB = take(6, left);
  left -= padB;
  const labelAdd = take(5, left);
  box.style.setProperty("--short-rule-gap", `${(8 + ruleAdd).toFixed(1)}px`);
  box.style.setProperty("--short-pad-t", `${(8.8 + padT).toFixed(1)}px`);
  box.style.setProperty("--short-pad-b", `${(10.4 + padB).toFixed(1)}px`);
  box.style.setProperty("--short-label-gap", `${(3.2 + labelAdd).toFixed(1)}px`);
}

/** Picks a scrollTop in [0, maxScroll] near `wanted` that never slices a line at the top edge. */
function pickWholeLineScroll(box: HTMLElement, wanted: number, maxScroll: number): number {
  const boxTop = box.getBoundingClientRect().top;
  const scrollNow = box.scrollTop;
  const lines: Array<[number, number]> = [];
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.nodeValue?.trim() || !node.parentElement) continue;
    if (node.parentElement.closest("[data-card-corner], .show")) continue;
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      if (r.height < 6 || r.width < 2) continue;
      lines.push([r.top - boxTop + scrollNow, r.bottom - boxTop + scrollNow]);
    }
  }
  const clean = (y: number) => !lines.some(([t, b]) => t < y - 0.5 && b > y + 0.5);
  if (clean(wanted)) return wanted;
  const stops = [0, ...lines.map(([t]) => Math.max(0, Math.floor(t - 6)))]
    .filter((y) => y <= maxScroll && clean(y))
    .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
  return stops[0] ?? 0;
}

/** Says on the element whether something is still hidden below, for the fade at its foot. */
export default function useMoreBelow(ref: RefObject<HTMLElement | null>, key: unknown) {
  const [more, setMore] = useState(false);
  // Center short prompts independently of the title. Reserve room for an inline reveal button.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new question or a reveal changes the available space.
  useLayoutEffect(() => {
    const box = ref.current;
    const prompt = box?.querySelector("[data-prompt]");
    if (!box || !prompt) return;
    if (box.closest("[data-effect]")) box.dataset.previewScroll = "";
    if (box.querySelector("[data-answer-start]")) {
      const words = box.firstElementChild as HTMLElement | null;
      if (!words || !box.closest("[data-sample]")) {
        box.style.removeProperty("--prompt-offset");
        return;
      }
      // the card to try: question and answer share the air above and below them
      const middle = () => {
        const air = Math.max(0, box.clientHeight - words.offsetHeight);
        box.style.setProperty("--prompt-offset", `${Math.round(air / 2)}px`);
      };
      middle();
      const sizes = new ResizeObserver(middle);
      sizes.observe(box);
      sizes.observe(words);
      return () => sizes.disconnect();
    }
    const place = () => {
      const bounds = box.getBoundingClientRect();
      const rect = prompt.getBoundingClientRect();
      const shift = parseFloat(box.style.getPropertyValue("--prompt-offset")) || 0;
      const top = rect.top - bounds.top + box.scrollTop - shift;
      const button = box.querySelector("[data-invite]") as HTMLElement | null;
      const end = button?.offsetHeight
        ? button.getBoundingClientRect().bottom - bounds.top + box.scrollTop - shift + 12
        : top + rect.height + 16;
      const center = (box.clientHeight - rect.height) / 2 - top;
      const offset = Math.max(0, Math.min(center, box.clientHeight - end));
      const next = `${Math.round(offset)}px`;
      fit(box); // reads as well: before anything is written, or the card is laid out once more
      if (box.style.getPropertyValue("--prompt-offset") !== next)
        box.style.setProperty("--prompt-offset", next);
    };
    // It first tells the sizes right after the layout and still before the card is painted. Asked
    // here instead, they would cost a layout of the page more for every card.
    const observer = new ResizeObserver(place);
    observer.observe(box);
    observer.observe(prompt);
    return () => observer.disconnect();
  }, [ref, key]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key changes at reveal.
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const answer = box.querySelector("[data-answer-start]") as HTMLElement | null;
    if (!answer) {
      clearShortAir(box);
      return;
    }
    breatheShortCard(box);
    fit(box); // before the answer is scrolled to: a clipped box cannot scroll
    const maxScroll = box.scrollHeight - box.clientHeight;
    if (maxScroll <= 1) {
      box.scrollTop = 0;
      return;
    }
    if (box.hasAttribute("data-preview-scroll")) {
      // The flip changes screen coordinates while the answer mounts. Use layout coordinates.
      let top = 0;
      for (
        let el: HTMLElement | null = answer;
        el && el !== box;
        el = el.offsetParent as HTMLElement | null
      ) {
        top += el.offsetTop;
      }
      box.scrollTop = top;
      return;
    }
    const offset = answer.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (offset > box.clientHeight * 0.55 || offset < 0) {
      const wanted = Math.max(0, Math.min(maxScroll, box.scrollTop + offset - 8));
      box.scrollTop = pickWholeLineScroll(box, wanted, maxScroll);
    }
  }, [ref, key]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another card or its answer changes the height without resizing the box.
  useEffect(() => {
    const box = ref.current;
    if (!box) return undefined;
    let frame = 0;
    const look = () => setMore(box.scrollTop + box.clientHeight < box.scrollHeight - 6);
    const measure = () => {
      fit(box);
      look();
    };
    // A decoded image and the reveal transform can change overflow without resizing the box.
    const settle = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const sizes = new ResizeObserver(settle);
    sizes.observe(box);
    const watch = () => {
      for (const child of box.children) sizes.observe(child);
    };
    watch();
    // an edited card may swap a paragraph for a list
    const parts = new MutationObserver(watch);
    parts.observe(box, { childList: true });
    box.addEventListener("scroll", look, { passive: true });
    box.addEventListener("load", settle, true);
    box.addEventListener("animationend", settle);
    box.addEventListener("transitionend", settle);
    return () => {
      sizes.disconnect();
      parts.disconnect();
      cancelAnimationFrame(frame);
      box.removeEventListener("load", settle, true);
      box.removeEventListener("animationend", settle);
      box.removeEventListener("transitionend", settle);
      box.removeEventListener("scroll", look);
    };
  }, [ref, key]);
  return more;
}
