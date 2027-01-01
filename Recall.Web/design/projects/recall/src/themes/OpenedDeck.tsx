import DeckWindow from "../components/DeckWindow.tsx";
import { useLayouts } from "./layouts.ts";
import { OLD_PARTS } from "./oldParts.ts";
import type useLibrary from "./useLibrary.ts";

type OpenedDeckProps = {
  library: Pick<ReturnType<typeof useLibrary>, "own" | "windowProps">;
};

/** The window of the opened deck: one for every theme, in its colours. Charcoal's and Olive's
 *  first windows are kept for the mixer. */
export default function OpenedDeck({ library: { own, windowProps } }: OpenedDeckProps) {
  const chosen = useLayouts()?.choices.deck;
  if (!windowProps) return null;
  const { id } = windowProps.course;

  const Old = OLD_PARTS.windows?.[chosen ?? ""];
  if (Old) {
    const index = own.findIndex((deck) => deck.course.id === id);
    return <Old key={id} {...windowProps} index={Math.max(0, index)} />;
  }
  return <DeckWindow key={id} {...windowProps} />;
}
