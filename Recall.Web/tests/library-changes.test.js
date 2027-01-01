// @vitest-environment jsdom
// An edit changes only what the server answered; the library is read again where that is not enough.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { courseDocument, toText } from "../design/projects/recall/src/cardProtocol.ts";
import { courseStats, studyQueue } from "../design/projects/recall/src/store.ts";
import * as Api from "../src/api.ts";
import { courseActions } from "../src/courseActions.ts";
import * as changes from "../src/libraryChanges.ts";
import { stateOf } from "../src/libraryState.ts";
import * as Offline from "../src/offline.ts";
import { useCardDeletes } from "../src/useCardDeletes.ts";
import { useLibrary } from "../src/useLibrary.ts";

const session = vi.hoisted(() => ({ id: 1 }));
vi.mock("../src/api.ts", () => {
  class ApiError extends Error {
    constructor(status, message) {
      super(message);
      this.status = status;
    }
  }
  const names = ["library", "updateCard", "createCard", "deleteCard", "updateTopic", "updateCourse", "reviewCard"];
  return {
    ApiError,
    getCurrentUser: () => ({ id: session.id }),
    onSessionChange: () => () => {},
    tryResumeSession: async () => true,
    api: Object.fromEntries(names.map((name) => [name, vi.fn()])),
  };
});
vi.mock("../src/accountData.ts", () => ({ becomeAccount: () => false, takeFarewell: () => null }));

const { api } = Api;
const viewer = { id: 1, key: "1", role: "User" };
const NEXT = { again: 0, hard: 1, good: 1, easy: 3 };
const text = (id) => ({ question: `Q${id}`, answer: `A${id}`, hint: "", difficulty: 3, tags: "" });
const fresh = { state: "New", reps: 0, intervalDays: 0 };
const course = (id, ownerId, more) => ({
  ...{ id, ownerId, code: `C${id}`, title: `Course ${id}`, description: "", visibility: "Private" },
  ...{ copiedFromId: null, icon: null, updatedAt: 5, adminChangedAt: null, ...more },
});
const topic = (id, courseId) => ({ id, courseId, title: `Topic ${id}`, summary: "", position: id });
/** What the server holds: three own cards (one due, one studied, one new) and a card of somebody else. */
const library = () => ({
  ...{ me: viewer, users: [viewer], signUpOpen: false },
  courses: [course(1, 1), course(2, 2, { visibility: "Public" }), course(3, 1, { copiedFromId: 1 })],
  topics: [topic(1, 1), topic(2, 1), topic(3, 2)],
  cards: [
    { id: 9, topicId: 1, ...text(9), ...fresh, dueInDays: null, nextIntervals: NEXT },
    { id: 8, topicId: 1, ...text(8), state: "Review", reps: 2, intervalDays: 6, dueInDays: 0, nextIntervals: NEXT },
    { id: 7, topicId: 1, ...text(7), state: "Review", reps: 3, intervalDays: 9, dueInDays: 4, nextIntervals: NEXT },
    { id: 6, topicId: 3, ...text(6), state: null, reps: null, intervalDays: null, dueInDays: null, nextIntervals: null },
  ],
});
const answer = (id, more) => {
  const { dueInDays, nextIntervals, ...card } = library().cards.find((one) => one.id === id) ?? { id, ...text(id), ...fresh };
  return { ...card, hint: null, ...more };
};

const toast = vi.fn();
let root, page, actions, deletes;
function Page() {
  page = useLibrary(toast);
  deletes = useCardDeletes(toast, page.reload, page.acceptChange);
  const state = stateOf(page.library ?? library());
  actions = courseActions({
    ...{ state, signedIn: true, waiting: "", toast, reload: page.reload, accept: page.acceptChange },
    ...{ setDialog: () => {}, sendDeletes: async () => true },
  });
  return null;
}
const shown = () => ({ ...page.library, cards: page.library.cards.filter((card) => !deletes.hidden.has(card.id)) });
const ids = () => shown().cards.map((card) => card.id);
const counts = () => ({ ...courseStats(stateOf(shown()), 1, viewer), queue: studyQueue(stateOf(shown()), viewer) });
const back = () => act(async () => void document.dispatchEvent(new Event("visibilitychange")));
const edit = (id, patch) => act(async () => void (edit.result = await actions.updateCard(id, patch, "Card saved.")));

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request: (_name, job) => job() } });
  vi.clearAllMocks();
  session.id = 1;
  api.library.mockReset().mockImplementation(async () => library());
  Offline.adoptOwner(1);
  root = createRoot(document.createElement("div"));
  await act(() => root.render(createElement(Page)));
  api.library.mockClear();
});
afterEach(async () => {
  await act(() => root.unmount());
  vi.useRealTimers();
});

it("puts an edited card in its place, keeps its progress and the counts, and reads nothing", async () => {
  const before = counts();
  api.updateCard.mockResolvedValue(answer(8, { question: "Better" }));
  await edit(8, { question: "Better" });
  expect(edit.result).toBe(true);
  const [, card] = library().cards;
  expect(page.library.cards[1]).toEqual({ ...card, question: "Better" });
  expect(ids()).toEqual([9, 8, 7, 6]);
  expect(counts()).toEqual(before);
  expect(Offline.loadSnapshot((one) => one).cards[1].question).toBe("Better");
  expect(api.library).not.toHaveBeenCalled();
});

it("sends an administrator's mark for a public course only, and shows what the server kept", async () => {
  const body = { title: "Course 1", description: "" };
  const kept = { ...course(1, 1, { visibility: "Public", promoted: true }), updatedAt: "2027-01-01T05:00:00Z" };
  api.updateCourse.mockResolvedValue(kept);
  await act(() => actions.saveCourse(course(1, 1), { ...body, visibility: "Public", promoted: true }));
  expect(api.updateCourse).toHaveBeenLastCalledWith(1, { visibility: "Public", promoted: true });
  expect(page.library.courses.find((one) => one.id === 1).promoted).toBe(true);
  expect(stateOf(page.library).courses.find((one) => one.id === 1).promoted).toBe(true);
  await act(() => actions.saveCourse(kept, { ...body, visibility: "Private", promoted: true }));
  expect(api.updateCourse).toHaveBeenLastCalledWith(1, { visibility: "Private" });
  await act(() => actions.saveCourse(kept, { ...body, title: "New", visibility: "Public" }));
  expect(api.updateCourse).toHaveBeenLastCalledWith(1, { title: "New" });
});

it("leaves the mark out of an exported course", () => {
  const marked = { ...library(), courses: [course(1, 1, { visibility: "Public", promoted: true })] };
  expect(toText(courseDocument(stateOf(marked), 1))).not.toMatch(/promoted/i);
});

it("puts a new card first, with the intervals of an unstudied card, and counts it", async () => {
  const before = counts();
  api.createCard.mockResolvedValue(answer(10, { topicId: 2 }));
  await act(() => actions.addCards(2, [text(10)]));
  expect(page.library.cards[0]).toEqual({
    ...{ id: 10, topicId: 2, ...text(10), ...fresh, dueInDays: null, nextIntervals: NEXT },
  });
  expect(counts().newCount).toBe(before.newCount + 1);
  expect(counts().queue).toHaveLength(before.queue.length + 1);
  expect(api.library).not.toHaveBeenCalled();
});

it("changes nothing when the server refuses, and says why", async () => {
  const before = page.library;
  api.updateCard.mockRejectedValue(new Api.ApiError(400, "Question is too long."));
  await edit(8, { question: "Long" });
  expect(edit.result).toMatch(/Question is too long/);
  expect(page.library).toBe(before);
  expect(api.library).not.toHaveBeenCalled();
});

it("brings a card back to its place after Undo, without a request", async () => {
  const before = counts();
  act(() => deletes.remove(8));
  expect(ids()).toEqual([9, 7, 6]);
  expect(counts().due).toBe(before.due - 1);
  act(() => toast.mock.calls.at(-1)[1].action.onSelect());
  expect(ids()).toEqual([9, 8, 7, 6]);
  expect(counts()).toEqual(before);
  expect(api.deleteCard).not.toHaveBeenCalled();
});

it("takes a deleted card out for good; a refused delete reads the library and shows it again", async () => {
  act(() => deletes.remove(8));
  await act(() => deletes.flush());
  expect(page.library.cards.map((card) => card.id)).toEqual([9, 7, 6]);
  expect(deletes.hidden.size).toBe(0);
  expect(api.library).not.toHaveBeenCalled();
  api.deleteCard.mockRejectedValueOnce(new Api.ApiError(500, "No"));
  act(() => deletes.remove(7));
  await act(() => deletes.flush());
  expect(ids()).toContain(7);
  expect(api.library).toHaveBeenCalledOnce();
});

it("sends the ratings that wait on this device before it shows an edit", async () => {
  Offline.queueReview(1, 7, "good");
  api.reviewCard.mockResolvedValue({});
  api.updateCard.mockResolvedValue(answer(8, { question: "Better" }));
  await edit(8, { question: "Better" });
  expect(api.reviewCard).toHaveBeenCalledOnce();
  expect(api.library).toHaveBeenCalledOnce();
  expect(Offline.keptReviews(1)).toEqual([]);
});

it("reads again when a read from before the edit is still on its way", async () => {
  const old = Promise.withResolvers();
  api.library.mockReturnValueOnce(old.promise);
  let first;
  act(() => void (first = page.reload()));
  const edited = library();
  edited.cards[1].question = "Better";
  api.library.mockResolvedValue(edited);
  api.updateCard.mockResolvedValue(answer(8, { question: "Better" }));
  await edit(8, { question: "Better" });
  await act(async () => {
    old.resolve(library());
    await first;
  });
  expect(page.library.cards[1].question).toBe("Better");
});

it("reads again when another device has rated the card", async () => {
  api.updateCard.mockResolvedValue(answer(8, { question: "Better", reps: 3, intervalDays: 15 }));
  await edit(8, { question: "Better" });
  expect(api.library).toHaveBeenCalledOnce();
});

it("reads once on coming back to the page after an edit: another device may have changed more", async () => {
  await back();
  expect(api.library).not.toHaveBeenCalled();
  api.updateTopic.mockResolvedValue({ ...topic(1, 1), title: "Renamed" });
  await act(() => actions.saveTopic(topic(1, 1), { title: "Renamed" }));
  expect(page.library.topics[0].title).toBe("Renamed");
  expect(api.library).not.toHaveBeenCalled();
  await back();
  await back();
  expect(api.library).toHaveBeenCalledOnce();
});

it("reads on coming back when another tab changed a text, not when it only rated", async () => {
  const notify = (saved) => {
    Offline.saveSnapshot(saved);
    const event = { key: Offline.SNAPSHOT, newValue: localStorage.getItem(Offline.SNAPSHOT) };
    act(() => void window.dispatchEvent(new StorageEvent("storage", event)));
  };
  const other = library();
  Object.assign(other.cards[1], { reps: 3, dueInDays: 15 });
  notify(other);
  await back();
  expect(api.library).not.toHaveBeenCalled();
  other.cards[1].question = "From the other tab";
  notify(other);
  await back();
  expect(api.library).toHaveBeenCalledOnce();
});

it("puts nothing into the library of another account", async () => {
  const before = page.library;
  const held = Promise.withResolvers();
  api.updateCard.mockReturnValue(held.promise);
  const saving = actions.updateCard(8, { question: "Better" });
  session.id = 2;
  api.library.mockReturnValue(new Promise(() => {}));
  held.resolve(answer(8, { question: "Better" }));
  await act(async () => void (await Promise.race([saving, Promise.resolve()])));
  expect(page.library).toBe(before);
});

it("leaves to the server what its answer does not say", () => {
  const all = library();
  const studied = { ...all, cards: all.cards.slice(1) };
  expect(changes.cardSaved(answer(6))(all)).toBeNull(); // somebody else's course
  expect(changes.cardDeleted(6)(all)).toBeNull();
  expect(changes.topicSaved(topic(3, 2))(all)).toBeNull();
  expect(changes.courseSaved({ ...course(2, 2), updatedAt: "2027-01-01T00:00:00Z" })(all)).toBeNull();
  expect(changes.cardSaved(answer(99))(all)).toBeNull(); // not known here yet
  expect(changes.cardsAdded([answer(10, { topicId: 1 })])(studied)).toBeNull(); // no intervals to take
});

it("keeps the server's order and forgets the source of a copy", () => {
  const many = changes.cardsAdded([10, 11].map((id) => answer(id, { topicId: 1 })))(library());
  expect(many.cards.map((card) => card.id)).toEqual([11, 10, 9, 8, 7, 6]);
  const saved = changes.courseSaved({ ...course(1, 1), updatedAt: "2027-01-01T00:00:00.1234567Z" })(library());
  expect(saved.courses.map((one) => one.id)).toEqual([1, 2, 3]);
  expect(saved.courses[0].updatedAt).toBe(Date.UTC(2027, 0, 1) + 123);
  const less = changes.courseDeleted(1)(library());
  expect(less.courses.map((one) => [one.id, one.copiedFromId])).toEqual([[2, null], [3, null]]);
  expect(changes.topicDeleted(2)(library()).topics.map((one) => one.id)).toEqual([1, 3]);
});
