import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  changedFrom,
  type Draft,
  draftFrom,
  emptyDraft,
  keepWritten,
  normalize,
  validate,
} from "../cardDraft.ts";
import { IconPlus } from "../components/Icons.tsx";
import { go, href } from "../route.ts";
import { cardsOf, courseById, courseStats, isOwner, nextIds, topicsOf } from "../store.ts";
import { DONE } from "../toasts.ts";
import useKeptDraft from "../useKeptDraft.ts";
import useOneAtATime from "../useOneAtATime.ts";
import type useRecallApp from "../useRecallApp.ts";
import { writingElsewhere } from "../writingElsewhere.ts";
import { useLayouts } from "./layouts.ts";

type CardEditorArgs = {
  app: ReturnType<typeof useRecallApp>["app"] & {
    createFirstTopic?: (courseId: number) => Promise<number | string>;
  };
  courseId?: number | string | null;
  topicId?: number | string | null;
  cardId?: number | string | null;
};

/** Writing one card, whatever the page looks like: the draft, where it goes, saving it.
 *  `missing`: the card or its deck is not there, or belongs to someone else. */
export default function useCardEditor({ app, courseId, topicId, cardId }: CardEditorArgs) {
  const { state, viewer } = app;
  const sample = useLayouts()?.sample;
  const course =
    courseId == null ? state.courses.find((c) => isOwner(viewer, c)) : courseById(state, courseId);
  const topics = course && isOwner(viewer, course) ? topicsOf(state, course.id) : [];
  const card = cardId
    ? state.cards.find(
        (c) =>
          c.id === cardId &&
          topics.some((t) => t.id === c.topicId) &&
          (topicId == null || c.topicId === topicId),
      )
    : null;
  const [topicPick, setTopicPick] = useState<number | string | null | undefined>(
    card?.topicId ?? topicId,
  );
  const topic = topicPick == null ? topics[0] : topics.find((t) => t.id === topicPick);
  const [start] = useState<Draft>(() => (card ? draftFrom(card) : emptyDraft()));
  const [draft, setDraft, kept] = useKeptDraft(cardId ?? `new.${course?.id}`, start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy: saving, run } = useOneAtATime();
  const question = useRef<{ focus: () => void; readonly element: HTMLElement | null } | null>(null);
  const change = useCallback(
    (patch: Partial<Draft>) => {
      setDraft((d) => ({ ...d, ...patch }));
      setErrors((prev) => (Object.keys(prev).length ? {} : prev));
    },
    [setDraft],
  );
  // a card that was left half-written says so once, with the way out
  const told = useRef(!kept.restored);
  const { toast } = app;
  useEffect(() => {
    if (told.current) return;
    told.current = true;
    toast("Your unsaved text is back.", {
      action: {
        label: card ? "Use the saved card" : "Start over",
        onSelect: () => setDraft(start),
      },
    });
  }, [toast, card, setDraft, start]);

  // the bar above the card takes these: the same object while someone types, so it stays as it is
  const { newTopic } = app;
  const crumbs = useMemo(() => {
    if (!course) return null;
    const list = topicsOf(state, course.id);
    return {
      course: course.title,
      href: href("course", { course: course.id }),
      topic: topic?.title ?? "First topic",
      topics: [
        ...list.map((t) => ({
          label: t.title,
          checked: t.id === topic?.id,
          onSelect: () => setTopicPick(t.id),
        })),
        { separator: true },
        {
          label: "New topic",
          icon: createElement(IconPlus),
          haspopup: "dialog" as const,
          onSelect: () => newTopic(course.id),
        },
      ],
    };
  }, [state, course, topic, newTopic]);

  if (!course || !isOwner(viewer, course) || (cardId && !card) || (topicPick != null && !topic))
    return { missing: true as const };

  const deck = () =>
    sample ? toast("Choose Open deck in the playground.") : go("course", { course: course.id });
  const empty = !draft.question.trim() && !draft.answer.trim();

  /** Stores the card; false when it cannot be yet. */
  const store = async () => {
    if (sample) {
      toast("Sample cards are not saved.");
      return false;
    }
    const found = validate(draft);
    setErrors(found);
    if (Object.keys(found).length) return false;
    try {
      const body = normalize(draft);
      if (card) {
        const changed = {
          ...changedFrom(start, body),
          ...(topic && topic.id !== card.topicId && { topicId: topic.id }),
        };
        const result =
          !Object.keys(changed).length || (await app.updateCard(card.id, changed, "Card saved."));
        if (result !== true) {
          toast(result || "Could not save this card.");
          return false;
        }
      } else {
        let into: number;
        if (topic) into = topic.id;
        else if (app.createFirstTopic) {
          const created = await app.createFirstTopic(course.id);
          if (typeof created !== "number") {
            toast(created);
            return false;
          }
          into = created;
        } else {
          into = nextIds(state.topics, state.nextId.topic, 1)[0][0];
          const result = await app.addTopic(course.id, "Cards");
          if (result !== true) {
            toast(result);
            return false;
          }
        }
        setTopicPick(into);
        const saved = await app.addCards(into, [body]);
        if (!saved?.length) return false;
      }
      kept.forget();
      return true;
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save this card.");
      return false;
    }
  };
  const save = () => run(store);
  async function saveNext() {
    const from = document.activeElement;
    if (!(await save())) return;
    if (card) return deck();
    app.toast("Card added.", DONE);
    setDraft((now) => keepWritten(now, draft, emptyDraft()));
    if (!writingElsewhere(from)) question.current?.focus();
  }
  async function done() {
    if ((empty && !card) || (await save())) deck();
  }
  function cancel() {
    kept.forget();
    deck();
  }

  const { cardCount } = courseStats(state, course.id, viewer);
  const inTopic = topic ? ` · ${cardsOf(state, topic.id).length} in ${topic.title}` : "";
  return {
    missing: false as const,
    course,
    card,
    draft,
    errors,
    saving,
    question,
    saveNext,
    done,
    cancel,
    change,
    count: `${cardCount} ${cardCount === 1 ? "card" : "cards"} in this deck${inTopic}`,
    crumbs,
  };
}
