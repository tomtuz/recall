import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rated } from "../src/libraryState.ts";
import * as offline from "../src/offline.ts";
import { fingerprint, recall, remember, writeRaw } from "../design/projects/recall/src/persist.ts";
import { href } from "../design/projects/recall/src/route.ts";
import * as store from "../design/projects/recall/src/store.ts";
import { clearSimulatorSecret } from "../src/totp.ts";

const DAY = 86_400_000;
const owner = { id: 1, role: "User" };
const admin = { id: 9, role: "Administrator" };
const course = (id, ownerId, visibility, extra = {}) => ({
  id, ownerId, visibility, title: `Course ${id}`, code: `C${id}`, description: "", createdDaysAgo: id, ...extra,
});
const card = (id, topicId, state, dueInDays = null) => ({ id, topicId, state, dueInDays, reps: 0 });

describe("store", () => {
  const state = {
    users: [],
    courses: [course(1, 1, "Private"), course(2, 2, "Public"), course(3, 2, "Private")],
    topics: [
      { id: 11, courseId: 1, position: 2, title: "Graph algorithms" },
      { id: 10, courseId: 1, position: 1, title: "Sorting" },
      { id: 20, courseId: 2, position: 1, title: "Graph theory" },
    ],
    cards: [
      card(1, 10, "New"), card(2, 10, "Review", 0), card(3, 11, "Relearning", -1),
      card(4, 11, "Review", 5), card(5, 20, "New"),
    ],
  };
  const ids = (list) => list.map((c) => c.id);

  it("shows only the courses a viewer may read", () => {
    expect(ids(store.visibleCourses(state, null, "all", ""))).toEqual([2]);
    expect(ids(store.visibleCourses(state, owner, "all", ""))).toEqual([1, 2]);
    expect(ids(store.visibleCourses(state, owner, "mine", ""))).toEqual([1]);
    expect(ids(store.visibleCourses(state, owner, "others", ""))).toEqual([2]);
    expect(ids(store.visibleCourses(state, admin, "all", ""))).toEqual([1, 2, 3]);
    expect(ids(store.visibleCourses(state, admin, "all", " c3 "))).toEqual([3]);
  });

  it("puts the latest edited course first", () => {
    const edited = { ...state, courses: [course(1, 1, "Public"), course(2, 1, "Public", { updatedAt: 5 })] };
    expect(ids(store.visibleCourses(edited, owner, "all", ""))).toEqual([2, 1]);
  });

  it("searches topic titles without disclosing private courses", () => {
    expect(ids(store.visibleCourses(state, null, "all", " GRAPH "))).toEqual([2]);
    expect(ids(store.visibleCourses(state, owner, "mine", "graph"))).toEqual([1]);
    expect(ids(store.visibleCourses(state, null, "all", "sorting"))).toEqual([]);
  });

  it("lets the owner and an administrator manage a course", () => {
    expect(store.canManage(owner, state.courses[0])).toBe(true);
    expect(store.canManage(owner, state.courses[1])).toBe(false);
    expect(store.canManage(admin, state.courses[1])).toBe(true);
    expect(store.canManage(null, state.courses[1])).toBe(false);
  });

  it("orders topics by position", () => {
    expect(ids(store.topicsOf(state, 1))).toEqual([10, 11]);
  });

  it("counts progress for the owner only", () => {
    expect(store.courseStats(state, 1, owner)).toEqual({
      topicCount: 2, cardCount: 4, due: 2, newCount: 1, learning: 1, review: 2,
    });
    expect(store.courseStats(state, 1, admin)).toMatchObject({ cardCount: 4, due: null, newCount: null });
  });

  it("queues the viewer's due cards, then new ones, at most 20", () => {
    expect(store.studyQueue(state, owner)).toEqual([2, 3, 1]);
    expect(store.studyQueue(state, owner, 2)).toEqual([]);
    const many = { ...state, cards: Array.from({ length: 30 }, (_, i) => card(i, 10, "New")) };
    expect(store.studyQueue(many, owner)).toHaveLength(20);
  });

  it("applies a rating with the API's interval", () => {
    const review = { ...card(1, 10, "Review", 0), nextIntervals: { good: 6 } };
    expect(rated(review, "good")).toMatchObject({ state: "Review", intervalDays: 6, dueInDays: 6, reps: 1 });
    expect(rated(review, "again")).toMatchObject({ state: "Relearning", dueInDays: 0 });
    expect(rated(card(1, 10, "New"), "again").state).toBe("Learning");
  });

  it.each([[0, "<10 min"], [1, "1 day"], [30, "30 days"], [31, "1 mo"], [90, "3 mo"]])(
    "labels %i days as %s",
    (days, label) => expect(store.intervalLabel(days)).toBe(label),
  );
});

describe("offline study", () => {
  const library = { me: { id: 1 }, courses: [], topics: [], cards: [card(1, 10, "Review", 3), card(2, 10, "New")] };
  const queued = () => offline.keptReviews(1);

  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000 * DAY, toFake: ["Date"] });
    offline.adoptOwner(1);
  });
  afterEach(() => vi.useRealTimers());

  it("moves due days forward by the days since the snapshot", () => {
    offline.saveSnapshot(library);
    vi.setSystemTime(1_002 * DAY);
    expect(offline.loadSnapshot(rated).cards.map((c) => c.dueInDays)).toEqual([1, null]);
  });

  it("applies queued ratings to the snapshot", () => {
    offline.saveSnapshot(library);
    offline.queueReview(1, 2, "again");
    expect(offline.loadSnapshot(rated).cards[1]).toMatchObject({ state: "Learning", reps: 1 });
  });

  it("never keeps or shows another account's library", () => {
    offline.saveSnapshot({ ...library, me: { id: 2 } });
    expect(offline.loadSnapshot(rated)).toBeNull();
    offline.saveSnapshot(library);
    offline.queueReview(1, 1, "good");
    offline.adoptOwner(2);
    expect(offline.loadSnapshot(rated)).toBeNull();
    expect(queued()).toEqual([]);
  });

  it("keeps unsent ratings when a session expires, drops them on logout", () => {
    offline.queueReview(1, 1, "good");
    offline.endSession();
    expect(queued()).toHaveLength(1);
    offline.clearAll();
    expect(queued()).toEqual([]);
  });

  it("keeps the first 429 and everything behind it", async () => {
    offline.queueReview(1, 1, "good");
    offline.queueReview(1, 2, "easy");
    const send = vi.fn().mockRejectedValue({ status: 429 });
    await offline.flushReviews(1, send);
    expect(queued()).toHaveLength(2);
    expect(send).toHaveBeenCalledOnce();
  });

  it("keeps two identical presses in one millisecond distinct, including on plain HTTP", async () => {
    const source = crypto;
    vi.stubGlobal("crypto", { getRandomValues: source.getRandomValues.bind(source) });
    const { operationId: first } = offline.queueReview(1, 7, "good");
    const { operationId: second } = offline.queueReview(1, 7, "good");
    expect(first).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(first).not.toBe(second);
    offline.removeReview(2, first);
    expect(queued()).toHaveLength(2);
    offline.removeReview(1, second);
    expect(queued().map(r => r.operationId)).toEqual([first]);
  });

  it("persists IDs for a queue left by an older build before sending", async () => {
    const old = { userId: 1, cardId: 7, rating: "good", at: Date.now() };
    localStorage.setItem("recall.offline.reviews", JSON.stringify([old, old]));
    const first = vi.fn().mockRejectedValue(new TypeError("response lost"));
    await offline.flushReviews(1, first);
    const ids = queued().map(r => r.operationId);
    expect(ids[0]).toBeTruthy();
    expect(ids[0]).not.toBe(ids[1]);
    expect(first).toHaveBeenCalledWith(7, "good", ids[0]);
    const retry = vi.fn();
    await offline.flushReviews(1, retry);
    expect(retry.mock.calls.map(args => args[2])).toEqual(ids);
    expect(queued()).toEqual([]);
  });

  it.each([true, false])("serializes concurrent syncs with Web Locks %s", async (locks) => {
    let tail = Promise.resolve();
    const request = vi.fn((_name, job) => (tail = tail.then(job)));
    vi.stubGlobal("navigator", locks ? { locks: { request } } : {});
    offline.queueReview(1, 1, "good");
    const hold = Promise.withResolvers();
    const send = vi.fn(() => hold.promise);
    const first = offline.flushReviews(1, send);
    const second = offline.flushReviews(1, send);
    hold.resolve();
    await Promise.all([first, second]);
    expect(send).toHaveBeenCalledOnce();
    if (locks) expect(request).toHaveBeenCalled();
  });

  it("sends ratings in order, drops refused ones and stops when unreachable", async () => {
    for (const id of [1, 2, 3, 4]) offline.queueReview(1, id, "good");
    const send = vi.fn(async (id) => {
      if (id === 2) throw Object.assign(new Error("gone"), { status: 404 });
      if (id === 3) throw new TypeError("offline");
    });
    expect(await offline.flushReviews(1, send)).toBe(1);
    expect(send.mock.calls.map(([id]) => id)).toEqual([1, 2, 3]);
    expect(queued().map((r) => r.cardId)).toEqual([3, 4]);
  });

  it("keeps the queue on a 401", async () => {
    offline.queueReview(1, 1, "good");
    await offline.flushReviews(1, () => Promise.reject(Object.assign(new Error(), { status: 401 })));
    expect(queued()).toHaveLength(1);
  });

  it("treats only 4xx answers as reachable", () => {
    expect([400, 404, 499, 500, 503, undefined].map((status) => offline.isUnreachable({ status }))).toEqual([
      false, false, false, true, true, true,
    ]);
  });
});

describe("persist", () => {
  it("refuses a delayed write or deletion after another tab swapped accounts", () => {
    vi.stubGlobal("window", { localStorage });
    const name = "draft.new";
    localStorage.setItem("recall.account.now", "2");
    localStorage.setItem("recall-lab:v1:draft.new", '"second"');
    expect(remember(name, "first")).toBe(false);
    expect(writeRaw(name, null)).toBe(false);
    expect(recall(name)).toBe("second");
  });

  it("remembers values and falls back when storage is missing or broken", () => {
    vi.stubGlobal("window", { localStorage });
    expect(remember("look", { a: 1 })).toBe(true);
    expect(recall("look")).toEqual({ a: 1 });
    expect(recall("missing", "x")).toBe("x");
    localStorage.setItem("recall-lab:v1:look", "{");
    expect(recall("look", "x")).toBe("x");
    vi.stubGlobal("window", {});
    expect(remember("look", 1)).toBe(false);
  });

  it("gives equal values equal fingerprints", () => {
    expect(fingerprint({ a: 1 })).toBe(fingerprint({ a: 1 }));
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }));
  });
});

it("builds a deep link without empty params", () => {
  expect(href("topic", { course: 1, topic: null })).toBe("#/recall?view=topic&course=1");
});

it("drops a two-factor secret an older build left", () => {
  localStorage.setItem("recall.lab.totpSecret", "GEZDGNBV");
  clearSimulatorSecret();
  expect(localStorage.getItem("recall.lab.totpSecret")).toBeNull();
});
