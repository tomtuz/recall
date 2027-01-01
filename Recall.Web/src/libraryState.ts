// GET /library in the shape the design's screens read (its store.ts). A course's painting and card
// paper have no place on the server: they stay in this browser, for each account (accountData.ts).
import { useCallback, useMemo, useState } from "react";
import type { CardDto, LibraryCard, LibraryDto } from "./apiTypes.ts";
import type { Card } from "./cardProtocol.ts";
import { withCovers } from "./covers.ts";
import { recall, remember } from "./persist.ts";
import { schedule as formula, type StoreState } from "./store.ts";

const LOOKS = "course-looks";
type Look = { cover?: string; cardStyle?: string };
type Looks = Record<string, Look>;

export const NOTHING: LibraryDto = {
  me: null,
  users: [],
  courses: [],
  topics: [],
  cards: [],
  signUpOpen: false,
};

/** The card as the server will answer after this rating: its own next interval where it gave one. */
export function rated<C extends LibraryCard>(card: C, rating: string): C {
  const next = formula(
    { ...card, intervalDays: card.intervalDays ?? 0 } as unknown as Card,
    rating,
  );
  const days = card.nextIntervals?.[rating] ?? next.intervalDays;
  return {
    ...card,
    state: next.state,
    intervalDays: days,
    dueInDays: days,
    reps: (card.reps ?? 0) + 1,
    nextIntervals: null, // they were for before this answer
  };
}

/** A retry's top-level dates describe the first receipt. Its card carries current progress. */
export function reviewed(result: CardDto) {
  const due = Date.parse(result.dueAt ?? "");
  const now = Math.max(Date.now(), Date.parse(result.lastReviewedAt ?? "") || 0);
  const dueInDays = Number.isFinite(due) ? Math.ceil((due - now) / 86_400_000) : null;
  return (card: LibraryCard): LibraryCard => {
    if (card.id !== result.id || result.reps == null || result.reps < (card.reps ?? 0)) return card;
    return {
      ...card,
      state: result.state,
      reps: result.reps,
      intervalDays: result.intervalDays,
      dueInDays,
      nextIntervals: null,
    };
  };
}

export function stateOf(library: LibraryDto, looks: Looks = {}): StoreState {
  const { me } = library;
  return {
    users: library.users.map((user) => ({
      ...user,
      key: String(user.id),
      email: me?.id === user.id ? me.email : "",
      role: me?.id === user.id ? me.role : user.isAdmin ? "Administrator" : "",
    })),
    courses: withCovers(
      library.courses.map((course) => ({
        ...course,
        adminChangedAt: course.adminChangedAt ?? undefined,
        createdDaysAgo: 0,
        ...looks[course.id],
      })),
    ),
    topics: library.topics,
    cards: library.cards.map((card) => ({
      ...card,
      state: card.state ?? "New",
      intervalDays: card.intervalDays ?? 0,
      reps: card.reps ?? 0,
    })),
    nextId: { course: 0, topic: 0, card: 0 }, // the server gives the numbers
  };
}

/** The looks somebody gave their courses, and how to change one; false when it could not be kept. */
export function useCourseLooks() {
  const [looks, setLooks] = useState<Looks>(() => recall<Looks | null>(LOOKS) ?? {});
  const style = useCallback((course: number, look: Look) => {
    const all = recall<Looks | null>(LOOKS) ?? {};
    const next = { ...all, [course]: { ...all[course], ...look } };
    setLooks(next);
    return remember(LOOKS, next);
  }, []);
  return useMemo(() => ({ looks, style }), [looks, style]);
}
