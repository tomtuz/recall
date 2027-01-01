// Local sample facts matching the sample decks (no network requests).
import type { State, Viewer } from "./cardProtocol.ts";
import type { FactsApp, LiveFacts } from "./liveFacts.ts";
import { isOwner } from "./store.ts";
import { ownDecks, totals } from "./themes/decks.ts";

const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const answer = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 240));

export function sampleFacts({ state, viewer }: FactsApp): LiveFacts {
  const own = state.courses.filter((c) => viewer && isOwner({ key: "", ...viewer }, c));
  return {
    card: (id) => {
      const card = state.cards?.find((c) => c.id === id);
      const due = card?.dueInDays;
      return answer({
        dueAt: due == null ? null : at(due),
        lastReviewedAt: card?.reps ? at((due ?? 0) - (card.intervalDays ?? 0)) : null,
        lapses: Math.floor((card?.reps ?? 0) / 4),
      });
    },
    account: () => answer({ createdAt: "2026-10-14T09:20:00Z", courseCount: own.length }),
    // a phone answered six reviews since this browser last looked
    today: () => {
      const { due, fresh } = totals(ownDecks(state as State, viewer as Viewer));
      return answer({ review: Math.max(0, due - 6), fresh });
    },
  };
}
