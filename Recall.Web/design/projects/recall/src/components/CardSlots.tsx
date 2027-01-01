import { type ReactNode, useDeferredValue } from "react";
import useMedia from "../useMedia.ts";
import styles from "./CardSlots.module.css";
import useWarmAnswer from "./useWarmAnswer.ts";

type Slot = {
  id: string | number;
  /** which card of the pile it is: with it the three places go round, and a card that has left
   *  gives its paper to the one that comes next. What draws it keys only its words by the card. */
  place?: number;
  /** how a short question stands on this card; left out for a long one */
  short?: string;
  /** question and answer: what draws them is fetched before its turn, its pictures too, whose size
   *  gives the card its height (useCardFit.ts) */
  words?: string;
  draw: () => ReactNode;
};

type CardSlotsProps = {
  shown: Slot;
  before?: Slot | null;
  after?: Slot | null;
};

type PlaceProps = { slot: Slot; waiting?: "before" | "after" };

function Place({ slot, waiting }: PlaceProps) {
  // unseen cards are drawn when there is time, never in the way of the finger
  const later = useDeferredValue(slot, null);
  const at = waiting ? later : slot;
  return (
    <div
      className={styles.slot}
      data-slot=""
      data-short-prompt={at?.short}
      data-wait={waiting}
      // it still holds the card that was here before
      data-stale={(at && at.id !== slot.id) || undefined}
      inert={Boolean(waiting)}
    >
      {at?.draw()}
    </div>
  );
}

/** The card shown and, where a finger turns the cards, the ones beside it: laid out in the same
 *  place but unseen, so going to one only uncovers it (useSwipeAway shows it under the finger). */
export default function CardSlots({ shown, before = null, after = null }: CardSlotsProps) {
  const touch = useMedia("(max-width: 40rem), (max-height: 30rem)"); // as in the styles
  useWarmAnswer(after?.words); // beside a keyboard it is not drawn yet, only made ready
  if (!touch) return <Place key={shown.id} slot={shown} />;
  const three = [before, shown, after].filter((slot) => slot != null);
  const key = ({ id, place }: Slot) => (place === undefined ? id : `place ${place % 3}`);
  // in the page they keep their order for good: a moved element would be painted again
  if (shown.place !== undefined) three.sort((a, b) => ((a.place ?? 0) % 3) - ((b.place ?? 0) % 3));
  return (
    <>
      {three.map((slot) => (
        <Place
          key={key(slot)}
          slot={slot}
          waiting={slot === shown ? undefined : slot === before ? "before" : "after"}
        />
      ))}
    </>
  );
}
