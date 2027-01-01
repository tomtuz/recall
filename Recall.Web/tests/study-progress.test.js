// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { putOnStage } from "../design/projects/recall/src/onStage.ts";
import { courseStats, studyQueue } from "../design/projects/recall/src/store.ts";
import { stateOf } from "../src/libraryState.ts";
import * as Offline from "../src/offline.ts";
import { useLibrary } from "../src/useLibrary.ts";

const read = vi.hoisted(() => vi.fn());
vi.mock("../src/api.ts", () => ({
  getCurrentUser: () => ({ id: 1 }),
  onSessionChange: () => () => {},
  tryResumeSession: async () => true,
  api: { library: read },
}));
vi.mock("../src/accountData.ts", () => ({ becomeAccount: () => false, takeFarewell: () => null }));

const viewer = { id: 1, key: "1" };
const initial = () => ({
  me: viewer, users: [viewer], courses: [{ id: 1, ownerId: 1 }], topics: [{ id: 1, courseId: 1 }],
  cards: [1, 2].map(id => ({ id, topicId: 1, state: "New", reps: 0, dueInDays: null, intervalDays: 0 })),
});
const toast = () => {};
let root, page;
function Page() {
  page = useLibrary(toast);
  return null;
}
const counts = () => courseStats(stateOf(page.library), 1, viewer);
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  read.mockReset().mockResolvedValue(initial());
  Offline.adoptOwner(1);
  putOnStage({ id: 1, revealed: true });
  root = createRoot(document.createElement("div"));
  await act(() => root.render(createElement(Page)));
});
afterEach(() => {
  act(() => root.unmount());
  putOnStage(null);
});

it("updates Today immediately, ignores an older read and reconciles once on return", async () => {
  const pending = Promise.withResolvers();
  read.mockReturnValueOnce(pending.promise);
  let earlier;
  await act(async () => { earlier = page.reload(); });
  const now = new Date().toISOString();
  act(() => page.acceptRating(1, {
    id: 1, state: "Relearning", reps: 2, intervalDays: 0, dueAt: now, lastReviewedAt: now,
  }));
  await act(async () => { pending.resolve(initial()); await earlier; });
  expect(counts()).toMatchObject({ due: 1, newCount: 1 });
  read.mockResolvedValue(page.library);
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  expect(read).toHaveBeenCalledTimes(3);
  await act(async () => putOnStage(null));
  expect(read).toHaveBeenCalledTimes(3);
});

it("follows a second tab's newer progress without echoing a read or importing a different account", async () => {
  const notify = () => window.dispatchEvent(new StorageEvent("storage", {
    key: Offline.SNAPSHOT, newValue: localStorage.getItem(Offline.SNAPSHOT),
  }));
  const other = initial();
  Object.assign(other.cards[0], { state: "Review", reps: 5, dueInDays: 7, intervalDays: 7 });
  Offline.saveSnapshot(other);
  act(notify);
  expect(counts()).toMatchObject({ due: 0, newCount: 1 });
  expect(studyQueue(stateOf(page.library), viewer)).toEqual([2]);
  Offline.saveSnapshot(initial());
  act(notify);
  expect(page.library.cards[0].reps).toBe(5);
  Offline.adoptOwner(2);
  Offline.saveSnapshot({ ...other, me: { id: 2 }, cards: [] });
  act(notify);
  expect(page.library.me.id).toBe(1);
  expect(page.library.cards).toHaveLength(2);
  expect(read).toHaveBeenCalledOnce();
});
