import { type RefObject, useLayoutEffect } from "react";
import cardFit from "../cardFit.ts";

type Card = { id?: string | number; question: string; answer: string };
type Kept = { high: number; wide?: number; beside: boolean; tall: number };

const KEPT = 60;
const kept = new Map<string, Kept>(); // a card and its size -> what was found for it
const PHONE = "(max-width: 40rem), (max-height: 30rem)"; // as in the styles
const TOP = 6; // its margin beside the words (RichProse.module.css)
const SMALL = 112; // 7rem: a picture its writer made small stays small

/** The height of what stands in the box, also where the box is taller. No screen coordinates: a card
 *  is measured while it turns or lies aside. */
function contentOf(box: HTMLElement) {
  let end = 0;
  for (const part of box.children) {
    const { offsetParent, offsetTop, offsetHeight } = part as HTMLElement;
    const from = offsetParent === box ? 0 : box.offsetTop + box.clientTop;
    end = Math.max(end, offsetTop - from + offsetHeight);
  }
  return end + Number.parseFloat(getComputedStyle(box).paddingBottom);
}

function roomOf(frame: HTMLElement, box: HTMLElement) {
  const style = getComputedStyle(frame);
  const around = frame.offsetHeight - box.clientHeight;
  const most = /^[\d.]+px$/.test(style.maxHeight) ? Number.parseFloat(style.maxHeight) : 0;
  // the height the owner gave it, else the one all cards of the session share (DeckSize.tsx)
  const own = Number.parseFloat(
    style.getPropertyValue("--own-card-h") || style.getPropertyValue("--deck-h"),
  );
  // a pixel less: the heights are whole numbers of sizes that are not
  return {
    room: (most ? most - around : box.clientHeight) - 1,
    aim: own ? own - around : undefined,
  };
}

/** The rows of pictures, as the style draws them; null while one of them has no size yet. */
function rowsOf(box: HTMLElement) {
  const rows = [];
  for (const figure of box.querySelectorAll<HTMLElement>("figure[data-size]")) {
    // the question's own, when the answer's moves; one still loading is 0 high, yet it counts
    if (!figure.getClientRects().length) continue;
    const still = [...figure.querySelectorAll("img")];
    const wide = figure.clientWidth;
    const moving = figure.querySelector<HTMLElement>("[data-moving]"); // its frame has its shape before it loads
    if (!moving && !still.length) continue; // its picture is missing: a line of words
    const drawn = still.length || !moving ? still : [moving];
    const usual = Math.max(...drawn.map((part) => part.offsetHeight));
    if (!moving && still.some((image) => !image.naturalHeight)) return null;
    const ratio = moving
      ? 480 / 280
      : still.reduce((sum, image) => sum + image.naturalWidth / image.naturalHeight, 0);
    const own = moving ? Infinity : Math.max(...still.map((image) => image.naturalHeight));
    const most = figure.dataset.size === "s" ? SMALL : Math.min(wide / ratio, own);
    rows.push({ figure, usual, ratio, most: Math.max(usual, most) });
  }
  return rows;
}

function wear(frame: HTMLElement, fit: Omit<Kept, "tall"> | null) {
  const { style } = frame;
  if (fit) style.setProperty("--picture-high", `${fit.high}px`);
  else style.removeProperty("--picture-high");
  if (fit?.beside) style.setProperty("--picture-wide", `${fit.wide}px`);
  else style.removeProperty("--picture-wide");
  frame.toggleAttribute("data-picture-beside", Boolean(fit?.beside));
}

function find(frame: HTMLElement, box: HTMLElement): Kept | null {
  wear(frame, null);
  const rows = rowsOf(box);
  if (!rows?.length) return null;
  const { room, aim } = roomOf(frame, box);
  const all = contentOf(box);
  const usual = Math.max(...rows.map((row) => row.usual));
  const most = matchMedia(PHONE).matches ? usual : Math.max(...rows.map((row) => row.most));
  const words = all - rows.reduce((sum, row) => sum + row.usual, 0);
  const [{ figure, ratio }] = rows;
  const text = figure.parentElement ?? figure;
  const sizes = {
    room,
    aim,
    wide: text.clientWidth,
    words,
    around: all - text.offsetHeight,
    picture: {
      rows: rows.length,
      usual,
      most,
      ratio,
      foot: figure.offsetHeight - rows[0].usual + TOP,
      alone: rows.length === 1 && text.childElementCount > 1,
    },
  };
  const use = (fit: ReturnType<typeof cardFit>): Kept => {
    const { high, wide, place } = fit;
    wear(frame, { high, wide, beside: place === "beside" });
    return { high, wide, beside: place === "beside", tall: contentOf(box) };
  };
  const first = use(cardFit(sizes));
  if (!first.beside || first.tall <= room) return first;
  // the narrower column made the words too long: whichever hides less
  const under = use(cardFit({ ...sizes, picture: { ...sizes.picture, alone: false } }));
  if (under.tall <= first.tall) return under;
  wear(frame, first);
  return first;
}

/** Gives the pictures of a studied card the height its words leave (cardFit.ts), before anything is
 *  painted. frame: the part with the card's height; box: the part that scrolls. A card that holds an
 *  unseen copy of itself ([data-whole]) is measured there, so turning it changes nothing. */
export default function useCardFit(
  frame: RefObject<HTMLElement | null>,
  box: RefObject<HTMLElement | null>,
  { id, question, answer }: Card,
  revealed: boolean,
) {
  const pictures = `${question}\n${answer}`.includes("![");
  // biome-ignore lint/correctness/useExhaustiveDependencies: other words are another card.
  useLayoutEffect(() => {
    const card = frame.current;
    if (!card || !box.current) return undefined;
    const text = card.querySelector<HTMLElement>("[data-whole]") ?? box.current;
    if (!pictures || !text.querySelector("[data-answer]")) {
      wear(card, null);
      return undefined;
    }
    let was = "";
    const sizeNow = () => {
      const { room, aim } = roomOf(card, text);
      return `${text.clientWidth}/${Math.round(room)}/${aim ?? ""}`;
    };
    const settle = () => {
      const size = sizeNow();
      if (was === `${size}/${contentOf(text)}`) return;
      const name = `${id}/${size}/${question.length}/${answer.length}`;
      const known = kept.get(name);
      if (known) {
        wear(card, known);
        if (!rowsOf(text)) return; // a picture comes later: its "load" calls again
      }
      if (!known || Math.abs(contentOf(text) - known.tall) > 1) {
        const found = find(card, text);
        kept.delete(name);
        if (found) kept.set(name, found);
        if (kept.size > KEPT) kept.delete(kept.keys().next().value ?? "");
      }
      was = `${sizeNow()}/${contentOf(text)}`;
    };
    settle();
    // the first card's renderer and a picture may come later than the card, and a window can change
    const sizes = new ResizeObserver(settle);
    sizes.observe(text);
    for (const part of text.children) sizes.observe(part);
    text.addEventListener("load", settle, true);
    window.addEventListener("resize", settle);
    return () => {
      sizes.disconnect();
      text.removeEventListener("load", settle, true);
      window.removeEventListener("resize", settle);
    };
  }, [frame, box, id, question, answer, revealed, pictures]);
}
