import { useMemo, useState } from "react";
import { usePageField } from "../pageDraft.ts";
import { go } from "../route.ts";
import { canManage, courseById, courseStats, isOwner, mayCopy, topicsOf } from "../store.ts";
import type useRecallApp from "../useRecallApp.ts";
import { courseCards, matching, otherDecks, ownDecks, totals } from "./decks.ts";
import { useLayouts } from "./layouts.ts";

/** One source of deck permissions, actions, and search for the painted libraries. */
export default function useLibrary(
  app: ReturnType<typeof useRecallApp>["app"],
  courseId?: number | string | null,
  find: string | null = null,
  explore = false,
) {
  const { state, viewer } = app;
  const sample = useLayouts()?.sample;
  // a tag leads to the shared decks that have it, or to the learner's own when only these do
  const tabFor = (text: string) =>
    matching(state, otherDecks(state, viewer), text).length > 0 ? "others" : "mine";
  const [asked, setAsked] = useState(find);
  const [tab, chooseTab] = usePageField("tab", () =>
    find ? tabFor(find) : viewer && !explore ? "mine" : "others",
  );
  const [search, searchFor] = usePageField("search", find ?? "");
  if (find && find !== asked) {
    setAsked(find);
    searchFor(find);
    chooseTab(tabFor(find));
  }
  const scope = viewer ? tab : "others";
  const own = useMemo(() => ownDecks(state, viewer), [state, viewer]);
  const sums = useMemo(() => totals(own), [own]);
  const source = useMemo(
    () => (scope === "mine" ? own : otherDecks(state, viewer)),
    [scope, own, state, viewer],
  );
  const decks = useMemo(() => matching(state, source, search), [state, source, search]);
  const open = courseId ? courseById(state, courseId) : null;
  const windowProps = open && {
    course: open,
    stats: courseStats(state, open.id, viewer),
    cards: courseCards(state, open.id),
    topics: topicsOf(state, open.id),
    owned: isOwner(viewer, open),
    adminChangedAt: canManage(viewer, open) ? open.adminChangedAt : undefined,
    actions: {
      onEdit: () => app.editCourse(open),
      onDeleteCourse: () => app.deleteCourse(open),
      onCover: () => app.editCover(open),
      onIcon: () => app.editIcon(open),
      onAi: () => app.openAi(open),
      // a guest is asked to log in
      onCopy: !viewer || mayCopy(viewer, open) ? () => app.copyCourse(open) : undefined,
      onCopyCard: app.copyCard,
      onDuplicate: app.duplicateCard,
      onMove: (card: { id: number | string }, topic: { id: number | string; title: string }) =>
        app.updateCard(Number(card.id), { topicId: Number(topic.id) }, `Moved to ${topic.title}.`),
      onDelete: app.deleteCard,
    },
    onClose: () =>
      sample ? app.toast("Choose Library in the playground to close the deck.") : go("library"),
  };
  return {
    own,
    sums,
    scope,
    search,
    decks,
    onTab: chooseTab,
    onSearch: searchFor,
    windowProps,
  };
}
