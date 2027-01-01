// The editor and study screen share the deck's paper choice.
import { isKept } from "../removed.ts";

export const CARD_STYLES = [
  { id: "framed", name: "Framed" },
  { id: "plain", name: "Plain" },
  { id: "engraved", name: "Engraved" },
  { id: "linen", name: "Linen" },
  { id: "tiles", name: "Tiles" },
  { id: "olive", name: "Olive" },
].filter(({ id }) => isKept("card", id));

export function deckStyle(course: unknown): string | undefined {
  if (!course || typeof course !== "object" || !("cardStyle" in course)) return undefined;
  return CARD_STYLES.find((s) => s.id === course.cardStyle)?.id;
}
export const cardStyleOf = (course?: unknown): string => deckStyle(course) ?? "framed";

const RICH = /```|\$\$|:::|!\[|^\s*([-*]|\d+\.)\s/m;

/** How a card lies: a short pair is centred like a printed card; anything with code, lists,
 *  pictures or a long text is set from the left on a wider card. */
export function layoutOf({
  question,
  answer,
}: {
  question: string;
  answer: string;
}): "wide" | "short" {
  return RICH.test(`${question}\n${answer}`) || answer.length > 190 || question.length > 130
    ? "wide"
    : "short";
}
