import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Course, State, Viewer } from "./cardProtocol.ts";
import { scrollsAside } from "./components/useSwipeAway.ts";
import { happened } from "./moments.ts";
import { putOnStage } from "./onStage.ts";
import { studyCue } from "./previewSound.ts";
import { RATINGS } from "./ratings.ts";
import {
  cardsOf,
  courseById,
  intervalLabel,
  mayLook,
  mayStudy,
  schedule,
  studyQueue,
  topicById,
  topicsOf,
} from "./store.ts";
import type useRecallApp from "./useRecallApp.ts";

type RecallApp = ReturnType<typeof useRecallApp>["app"];

export type StudySnapshot = {
  queue: number[];
  index: number;
  revealed: boolean;
  tally: Record<string, number>;
  studied: Record<string, number>;
  rated?: Record<number, string>;
};

/** Whose session it is, over which course (none: all of them), and where it was left. */
export type StudyVisit = {
  viewer: string;
  course: number | null;
  state?: Partial<StudySnapshot> | null;
  /** the whole deck is only looked through: no card is rated and nothing is kept */
  only?: boolean;
};

export type StudyController = ReturnType<typeof useStudyController>;

// keys meant for a field, a menu or a dialog (the image viewer) are not study keys
function typing(el: EventTarget | null, scope?: HTMLElement) {
  if (!(el instanceof HTMLElement)) return false;
  const dialog = el.closest("dialog");
  return (
    (dialog && dialog !== scope) ||
    (scope && el.closest("[data-playground-controls], [popover], summary, a")) ||
    el.closest('input, textarea, select, [contenteditable="true"], [role="menu"], [data-review]')
  );
}

export const ActiveStudy = createContext<StudyController | null>(null);
export const DEFAULT_REVEAL = { align: "center", size: 110, duration: 175 };
export type StudyPreviewOptions = {
  motion?: Partial<typeof import("./components/MotionControls.tsx").initial>;
  onCue?: (event: "reveal" | "next") => void;
};
export default function useStudySession(): StudyController | null {
  return useContext(ActiveStudy);
}

/** The same for a page that is only ever drawn inside a session. */
export function useOpenStudy(): StudyController {
  const session = useStudySession();
  if (!session) throw new Error("A study page was drawn outside a study session.");
  return session;
}

/** Whether a card is on the table: not when the pile is empty or done. */
export const hasCard = (
  session: StudyController,
): session is StudyController & { card: NonNullable<StudyController["card"]> } =>
  session.card != null;

/** A study session: up to 20 cards, explicit reveal, four ratings. Space reveals, 1–4 rate
 *  (only while the answer is shown), Space hides it again, S or → skips: a skipped card is not
 *  rated and stays due. ← goes back; a card rated in this session is only looked at again. The
 *  counter advances only after the rating is stored; a failed rating keeps the card and answer
 *  on screen. Every design's study page draws from this one. It stays while the reader goes in
 *  and out of studying (`visit` is null outside), so the page around it is never built anew. */
export function useStudyController(
  app: RecallApp,
  visit: StudyVisit | null,
  paused = false,
  preview?: StudyPreviewOptions,
) {
  const isolated = Boolean(preview);
  const cue = preview?.onCue;
  const { state, viewer } = app;
  const courseId = visit?.course;
  const saved = visit?.state;
  const only = Boolean(visit?.only);
  const course = courseId ? courseById(state, courseId) : null;
  const first = () =>
    visit ? (saved?.queue ?? (only ? everyCard : opening)(state, viewer, courseId)) : [];
  const [queue, setQueue] = useState<number[]>(first);
  const [index, setIndex] = useState(saved?.index ?? 0);
  const [revealed, setRevealed] = useState(saved?.revealed ?? false);
  const reveal = useCallback(() => {
    if (isolated) cue?.("reveal");
    else if (import.meta.env.DEV) studyCue("reveal");
    setRevealed(true);
  }, [isolated, cue]);
  const [pending, setPending] = useState<string | null>(null); // the rating being stored
  const [tally, setTally] = useState<Record<string, number>>(saved?.tally ?? {});
  const [studied, setStudied] = useState<Record<string, number>>(saved?.studied ?? {}); // course id → cards rated this session
  const [rated, setRated] = useState<Record<number, string>>(saved?.rated ?? {}); // card id → its rating
  const busyRef = useRef(false);
  const key = visit ? `${visit.viewer}-${visit.course}${only ? "-look" : ""}` : null;
  const [begun, setBegun] = useState(key);
  const [toolsOut, setToolsOut] = useState(false); // the row of icons in the card's corner
  // left for a moment from the card itself, to edit it or look something up (stepOut)
  const [aside, setAside] = useState<{ key: string; state: StudySnapshot } | null>(null);
  // somebody else's or another course's session: it starts afresh before anything is drawn
  if (key !== begun) {
    const back = aside && aside.key === key ? aside.state : saved;
    if (key) setAside(null);
    setBegun(key);
    setQueue(back?.queue ?? first());
    setIndex(back?.index ?? 0);
    setRevealed(back?.revealed ?? false);
    setPending(null);
    setTally(back?.tally ?? {});
    setStudied(back?.studied ?? {});
    setRated(back?.rated ?? {});
  }
  const visits = useRef(0); // a rating stored after its session was left counts in no other
  // biome-ignore lint/correctness/useExhaustiveDependencies: it counts the sessions
  useLayoutEffect(() => {
    visits.current += 1;
    busyRef.current = false;
  }, [key]);
  const hide = useCallback(() => {
    if (!busyRef.current) setRevealed(false);
  }, []);
  // a card deleted meanwhile, here or on another device, leaves what is still to come
  const stays = queue.filter((id, i) => i < index || state.cards.some((c) => c.id === id));
  if (stays.length < queue.length) {
    if (stays[index] !== queue[index]) setRevealed(false);
    setQueue(stays);
  }
  // all of them, for the one size they share (DeckSize.tsx)
  const cards = useMemo(() => {
    const kept = new Map(state.cards.map((c) => [c.id, c]));
    return queue.flatMap((id) => kept.get(id) ?? []);
  }, [queue, state.cards]);
  const done = index >= queue.length;
  const card = done ? undefined : state.cards.find((c) => c.id === queue[index]);
  // the cards beside it, drawn unseen so that going to one is instant
  const beside = (by: 1 | -1) => {
    const near = card && state.cards.find((c) => c.id === queue[index + by]);
    const nearTopic = near && topicById(state, near.topicId);
    return near
      ? {
          card: near,
          topic: nearTopic,
          cardCourse: nearTopic ? courseById(state, nearTopic.courseId) : null,
          position: index + 1 + by,
        }
      : null;
  };
  const shownId = card?.id;
  const given = card ? rated[card.id] : undefined;
  useLayoutEffect(() => {
    if (!isolated) putOnStage(shownId ? { id: shownId, revealed } : null);
  }, [shownId, revealed, isolated]);
  useLayoutEffect(() => {
    if (!isolated) return () => putOnStage(null);
  }, [isolated]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: what was skipped ends with its session
  useEffect(() => app.clearSkipped, [app.clearSkipped, key]);

  async function rate(rating: string) {
    if (busyRef.current || !card || !revealed || given || only) return;
    busyRef.current = true;
    setPending(rating);
    const during = visits.current;
    const ok = await app.rateCard(card.id, rating);
    if (visits.current !== during) return;
    busyRef.current = false;
    setPending(null);
    if (!ok) return;
    if (isolated) cue?.("next");
    else if (import.meta.env.DEV) studyCue(index + 1 === queue.length ? "complete" : rating);
    const counted = { ...tally, [rating]: (tally[rating] ?? 0) + 1 };
    setTally(counted);
    setRated((all) => ({ ...all, [card.id]: rating }));
    if (!isolated)
      happened("rated", {
        rating,
        first: index === 0,
        left: queue.length - index - 1,
        tally: counted,
      });
    const of = topicById(state, card.topicId)?.courseId;
    if (of != null) setStudied((s) => ({ ...s, [of]: (s[of] ?? 0) + 1 }));
    setRevealed(false);
    // deleted while its rating was stored: the next card has its place already
    setIndex((i) => (queueRef.current[i] === card.id ? i + 1 : i));
  }

  function skip() {
    if (busyRef.current || !card) return;
    cue?.("next");
    const { id } = card;
    setRevealed(false);
    setIndex(index + 1);
    if (given || only) return; // only looked at
    app.toast("Skipped", {
      skipped: true,
      action: { label: "Undo", onSelect: () => unskip(id) },
    });
  }

  function back() {
    if (busyRef.current || index === 0) return;
    app.clearSkipped();
    setRevealed(false);
    setIndex(index - 1);
  }

  /** The skipped card is the open one again, wherever the session is by now. */
  function unskip(id: number) {
    const at = queueRef.current.indexOf(id);
    if (busyRef.current || at < 0 || at >= indexRef.current) return; // open or ahead already
    const now = indexRef.current - 1;
    setQueue((ids) => ids.filter((x) => x !== id).toSpliced(now, 0, id));
    setRevealed(false);
    setIndex(now);
  }

  const indexRef = useRef(index);
  const queueRef = useRef(queue);
  const keys = useRef({ rate, skip, back });
  useLayoutEffect(() => {
    indexRef.current = index;
    queueRef.current = queue;
    keys.current = { rate, skip, back };
  });
  const handleKey = useCallback(
    (event: KeyboardEvent, scope?: HTMLElement) => {
      if (
        !card ||
        event.repeat ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        typing(event.target, scope)
      )
        return;
      const aside = event.target instanceof Element && scrollsAside(event.target, document.body);
      if (event.key === " " && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        if (revealed) hide();
        else reveal();
      } else if (event.key.toLowerCase() === "s" || (event.key === "ArrowRight" && !aside)) {
        event.preventDefault();
        keys.current.skip();
      } else if (event.key === "ArrowLeft" && !aside) {
        event.preventDefault();
        keys.current.back();
      } else if (revealed) {
        const r = RATINGS.find((x) => x.key === event.key);
        if (r) {
          event.preventDefault();
          void keys.current.rate(r.id);
        }
      }
    },
    [revealed, card, reveal, hide],
  );
  useEffect(() => {
    if (paused || isolated) return;
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [handleKey, paused, isolated]);

  const topic = card ? topicById(state, card.topicId) : null;
  const summary = visit && done ? summaryOf(app, courseId, studied) : null;
  const emptyNote =
    summary?.nextDueDays != null
      ? "Every card is scheduled for later."
      : course && !only && !mayStudy(viewer, course)
        ? "Only the owner can study this course."
        : "Add a card to start studying.";
  const snapshot: StudySnapshot = { queue, index, revealed, tally, studied, rated };
  return {
    snapshot,
    viewer,
    toast: app.toast,
    toolsOut,
    toggleTools: () => setToolsOut((out) => !out),
    /** The reader goes to another page for a moment: coming back shows this card again. */
    stepOut() {
      if (key && !isolated) setAside({ key, state: snapshot });
    },
    course,
    only,
    card,
    cards,
    topic,
    cardCourse: topic ? courseById(state, topic.courseId) : null,
    position: index + 1,
    before: beside(-1),
    after: beside(1),
    index,
    total: queue.length,
    done,
    revealed,
    reveal,
    hide,
    given,
    back: index > 0 ? back : null,
    motion: preview?.motion ? { ...DEFAULT_REVEAL, ...preview.motion } : DEFAULT_REVEAL,
    handleKey,
    rate,
    skip,
    pending,
    previews: card
      ? Object.fromEntries(
          RATINGS.map((r) => [
            r.id,
            intervalLabel(card.nextIntervals?.[r.id] ?? schedule(card, r.id).intervalDays),
          ]),
        )
      : {},
    summary,
    emptyNote,
    tally,
    restart() {
      app.clearSkipped();
      setQueue((only ? everyCard : studyQueue)(state, viewer, courseId));
      setIndex(0);
      setTally({});
      setStudied({});
      setRated({});
    },
  };
}

/** A guest who has answered every card of a public deck may go through it again. */
function opening(state: State, viewer: Viewer | null, courseId: number | null | undefined) {
  const queue = studyQueue(state, viewer, courseId);
  if (viewer || queue.length || !mayStudy(viewer, courseById(state, courseId))) return queue;
  return everyCard(state, viewer, courseId).slice(0, 20);
}

/** All cards of a deck in their order, whoever may read it. */
function everyCard(state: State, viewer: Viewer | null, courseId: number | null | undefined) {
  if (!mayLook(viewer, courseById(state, courseId))) return [];
  return topicsOf(state, courseId).flatMap((topic) =>
    cardsOf(state, topic.id).map((card) => card.id),
  );
}

/** What the end of a session says: the books studied, what is still due and when the next card is. */
function summaryOf(
  { state, viewer }: { state: State; viewer: Viewer | null },
  courseId: number | null | undefined,
  studied: Record<string, number>,
) {
  const courses = new Set(
    state.courses
      .filter((c) => (courseId ? c.id === courseId : true) && mayStudy(viewer, c))
      .map((c) => c.id),
  );
  const topics = new Set(state.topics.filter((t) => courses.has(t.courseId)).map((t) => t.id));
  const days = state.cards
    .filter((c) => topics.has(c.topicId) && typeof c.dueInDays === "number" && c.dueInDays > 0)
    .map((c) => c.dueInDays as number);
  return {
    books: Object.entries(studied)
      .map(([id, count]) => ({ course: courseById(state, Number(id)), count }))
      .filter((book): book is { course: Course; count: number } => Boolean(book.course))
      .sort((x, y) => y.count - x.count),
    moreDue: studyQueue(state, viewer, courseId).length,
    nextDueDays: days.length ? Math.min(...days) : null,
  };
}
