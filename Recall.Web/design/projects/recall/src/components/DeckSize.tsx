import { memo, useLayoutEffect, useRef } from "react";
import deckHeight from "../deckHeight.ts";
import { layoutOf } from "../themes/cardStyles.ts";
import useMedia from "../useMedia.ts";
import styles from "./DeckSize.module.css";
import { PictureSpace } from "./ImageRow.tsx";
import paper from "./PaperCard.module.css";
import WholeCard from "./WholeCard.tsx";

type DeckCard = { id: string | number; question: string; answer: string };
type DeckSizeProps = {
  cards: DeckCard[];
  body?: string;
  frame?: string;
};

const One = memo(function One({
  card,
  body,
  frame,
}: {
  card: DeckCard;
  body: string;
  frame: string;
}) {
  return (
    <div
      className={`${paper.card} ${styles.card}`}
      data-body={body}
      data-frame={frame}
      data-layout={layoutOf(card)}
    >
      <div className={`${paper.paper} ${styles.paper}`} data-one="">
        <WholeCard card={card} tools />
      </div>
    </div>
  );
});

/** Works out one size for all cards of the session before the first is painted, and again when the
 *  window changes: --deck-h on the part around it, data-deck-wide where one card is a wide one.
 *  On a phone every card fills the screen already. */
export default function DeckSize({ cards, body = "stack", frame = "framed" }: DeckSizeProps) {
  const touch = useMedia("(max-width: 40rem), (max-height: 30rem)"); // as in the styles
  const box = useRef<HTMLDivElement | null>(null);
  const room = useRef<HTMLSpanElement | null>(null);
  const wide = cards.some((card) => layoutOf(card) === "wide");
  // biome-ignore lint/correctness/useExhaustiveDependencies: other cards have other heights.
  useLayoutEffect(() => {
    const all = box.current;
    const at = all?.parentElement; // a ref to it is not set yet: children come first
    if (touch || !at || !all) return undefined;
    at.toggleAttribute("data-deck-wide", wide);
    const measure = () => {
      const each = [...all.querySelectorAll<HTMLElement>("[data-one]")];
      const height = deckHeight(
        each.map((one) => one.offsetHeight),
        room.current?.offsetHeight ?? 0,
      );
      if (height) at.style.setProperty("--deck-h", `${height}px`);
    };
    measure();
    // rich text and the letters may come later than the cards, and a window can change
    const sizes = new ResizeObserver(measure);
    for (const part of all.children) sizes.observe(part);
    return () => {
      sizes.disconnect();
      at.style.removeProperty("--deck-h");
      at.removeAttribute("data-deck-wide");
    };
  }, [cards, touch, wide, body, frame]);
  if (touch) return null;
  return (
    <PictureSpace value={true}>
      <div ref={box} className={styles.cards} aria-hidden="true" inert>
        <span ref={room} className={styles.room} />
        {cards.map((card) => (
          <One key={card.id} card={card} body={body} frame={frame} />
        ))}
      </div>
    </PictureSpace>
  );
}
