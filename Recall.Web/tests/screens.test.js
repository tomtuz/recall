// @vitest-environment jsdom
// The whole page in jsdom, with a server that answers GET /library (and /auth/refresh for Ada).
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser, logout } from "../src/api.ts";
import { keptReviews, loadSnapshot } from "../src/offline.ts";
import { rated } from "../src/libraryState.ts";

// a change of account starts the page again: accountData.test.js covers it, jsdom cannot
vi.mock("../src/accountData.ts", () => ({
  canWriteDraft: () => true,
  becomeAccount: () => false,
  takeFarewell: () => null,
  dropDrafts() {},
}));

const PAGE = "../design/projects/recall/src/";
const COLD_MS = 60_000; // the first import turns every screen into JavaScript
let root;
let RecallPage;
let library;
let calls;
// without the unseen copies that only measure how high a card is
const text = () => {
  const page = document.querySelector("#root").cloneNode(true);
  for (const unseen of page.querySelectorAll("[data-whole]")) unseen.remove();
  return page.textContent;
};
const settle = (check) =>
  vi.waitFor(
    async () => {
      await act(async () => {});
      check();
    },
    { timeout: 15_000, interval: 20 },
  );

const EMPTY = { me: null, users: [], courses: [], topics: [], cards: [], signUpOpen: false };
const ADA = { id: 1, email: "ada@example.test", displayName: "Ada Lovelace", role: "User" };
const card = (id) => ({
  id,
  topicId: 1,
  question: `Question ${id}`,
  answer: `Answer ${id}`,
  hint: "",
  difficulty: 3,
  tags: "",
  state: "New",
  dueInDays: null,
  intervalDays: 0,
  reps: 0,
  nextIntervals: null,
});
const adaWith = (...ids) => ({
  ...EMPTY,
  me: { ...ADA, name: ADA.displayName, twoFactor: false, icon: null },
  users: [{ id: 1, name: ADA.displayName, role: "User", icon: null }],
  courses: [
    { id: 1, title: "Algorithms", code: "ALG", description: "", visibility: "Private", ownerId: 1, createdDaysAgo: 1, icon: null },
  ],
  topics: [{ id: 1, courseId: 1, title: "Sorting", summary: "", position: 1 }],
  cards: ids.map(card),
});

const answer = (body, status = 200) => new Response(JSON.stringify(body), { status });
const serve = async (url, options = {}) => {
  const path = String(url).replace(/^.*\/api\/v1/, "");
  calls.push(`${options.method ?? "GET"} ${path}`);
  if (path === "/library") return answer(library);
  if (path === "/auth/refresh" && library.me)
    return answer({ accessToken: "t", csrfToken: "test-token", expiresIn: 900, user: ADA });
  if (path.endsWith("/review")) {
    const id = Number(path.split("/")[2]);
    const current = library.cards.find(item => item.id === id) ?? card(id);
    const reviewedAt = new Date().toISOString();
    const nextDueAt = new Date(Date.parse(reviewedAt) + 4 * 86400000).toISOString();
    Object.assign(current, { state: "Review", reps: 3, intervalDays: 4, dueInDays: 4 });
    return answer({
      card: { ...current, dueAt: nextDueAt, lastReviewedAt: reviewedAt },
      appliedRating: "good", nextDueAt, intervalDays: 4, reviewedAt,
    });
  }
  return answer({ code: "UNAUTHORIZED", message: "no" }, 401);
};

beforeAll(async () => {
  ({ default: RecallPage } = await import(`${PAGE}RecallPage.tsx`));
  await import(`${PAGE}themes/ThemesPage.tsx`);
  await import(`${PAGE}themes/screens/Study.tsx`);
}, COLD_MS);

beforeEach(() => {
  calls = [];
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("matchMedia", (media) => ({
    matches: false,
    media,
    addEventListener() {},
    removeEventListener() {},
  }));
  const Watcher = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  vi.stubGlobal("ResizeObserver", Watcher);
  vi.stubGlobal("IntersectionObserver", Watcher);
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  Element.prototype.getAnimations ??= () => [];
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.querySelector("#root"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  // Storage is reset between tests. End the module's in-memory session as well.
  if (getCurrentUser()) await logout();
  window.location.hash = "";
});

const open = async (hash) => {
  if (library.me) localStorage.setItem("recall.csrf", "test-token");
  window.location.hash = hash;
  await act(async () => root.render(h(RecallPage)));
};

describe("RecallPage for a guest", () => {
  it("requests the library first on a fresh visit", async () => {
    library = EMPTY;
    await open("#/recall?view=library");
    await settle(() => expect(calls).toContain("GET /library"));
    expect(calls).toEqual(["GET /library"]);
    expect(localStorage.getItem("recall.session.expired")).toBeNull();
  }, COLD_MS);

  it.each(["study", "profile"])(
    "asks to log in on the %s view",
    async (view) => {
      library = EMPTY;
      await open(`#/recall?view=${view}`);
      await settle(() => expect(text()).toContain("Log in to continue"));
    },
    COLD_MS,
  );

  it.each(["library", "today", "foo", "constructor", "course&course=1", "topic&course=1&topic=1"])(
    "opens %s without a login or a failure",
    async (view) => {
      library = EMPTY;
      await open(`#/recall?view=${view}`);
      await settle(() => {
        expect(calls).toContain("GET /library");
        expect(document.querySelector("[aria-busy]")).toBeNull();
        expect(text().length).toBeGreaterThan(40);
      });
      expect(text()).not.toMatch(/went wrong|could not be shown/i);
    },
    COLD_MS,
  );

  it("offers no account while sign-up is closed", async () => {
    library = EMPTY;
    await open("#/recall?view=library");
    await settle(() => expect(text()).toContain("Log in"));
    expect(text()).not.toContain("Sign up");
  });
});

it("waits for the returning account before asking for any library", async () => {
  library = adaWith(1);
  const held = Promise.withResolvers();
  vi.stubGlobal("fetch", async (url, options) => {
    if (url.endsWith("/auth/refresh")) await held.promise;
    return serve(url, options);
  });
  await open("#/recall?view=library");
  expect(calls).toEqual([]);
  await act(async () => held.resolve());
  await settle(() => expect(calls).toEqual(["POST /auth/refresh", "GET /library"]));
  expect(getCurrentUser().id).toBe(ADA.id);
}, COLD_MS);

it("opens as usual when the first refresh is refused once", async () => {
  library = adaWith(1);
  let refused = 0;
  const said = new Set();
  vi.stubGlobal("fetch", async (url, options) => {
    if (!url.endsWith("/auth/refresh") || refused++) return serve(url, options);
    return new Response("{}", { status: 429, headers: { "Retry-After": "1" } });
  });
  await open("#/recall?view=library");
  await settle(() => {
    said.add(text());
    expect(text()).toContain("Algorithms");
  });
  expect(calls).toEqual(["POST /auth/refresh", "GET /library"]);
  expect([...said].join()).not.toMatch(/session ended|log in|went wrong|problem|too many/i);
}, COLD_MS);

describe("a study session when cards disappear on the server", () => {
  const press = (key) =>
    act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    });
  /** What is on the open card; the ones beside it are drawn unseen. */
  const shows = (words) => settle(() => expect(text()).toContain(words));
  const now = async (...ids) => {
    library = adaWith(...ids);
    await act(async () => window.dispatchEvent(new Event("online")));
    await settle(() => {});
  };
  const study = async (...ids) => {
    library = adaWith(...ids);
    await open("#/recall?view=study");
    await shows("Question 1");
  };

  it("uses three rating responses and reads the library once at the end", async () => {
    await study(1, 2, 3);
    calls.length = 0;
    for (const id of [1, 2, 3]) {
      await press(" ");
      await shows(`Answer ${id}`);
      await press("3");
      await settle(() => expect(calls).toContain(`POST /cards/${id}/review`));
      expect(loadSnapshot(rated).cards[id - 1]).toMatchObject({
        state: "Review", reps: 3, intervalDays: 4, dueInDays: 4,
      });
    }
    await settle(() => expect(calls).toContain("GET /library"));
    expect(calls).toEqual([
      "POST /cards/1/review", "POST /cards/2/review", "POST /cards/3/review", "GET /library",
    ]);
  }, COLD_MS);

  it("keeps a failed middle card and reconciles once on leaving Study", async () => {
    await study(1, 2, 3);
    calls.length = 0;
    await press(" ");
    await press("3");
    await press(" ");
    await shows("Answer 2");
    vi.stubGlobal("fetch", async (url, options) => {
      if (String(url).endsWith("/cards/2/review")) return answer({}, 409);
      return serve(url, options);
    });
    await press("3");
    await shows("Answer 2");
    expect(keptReviews(1)).toEqual([]);
    expect(loadSnapshot(rated).cards.map(c => c.reps)).toEqual([3, 0, 0]);
    expect(calls).toEqual(["POST /cards/1/review"]);
    await act(async () => { window.location.hash = "#/recall?view=today"; });
    await settle(() => expect(calls).toEqual(["POST /cards/1/review", "GET /library"]));
  }, COLD_MS);

  const blockRatings = () => {
    const write = localStorage.setItem;
    localStorage.setItem = (key, value) => {
      if (key.startsWith("recall.offline.reviews")) throw new Error("quota");
      write(key, value);
    };
    return () => { localStorage.setItem = write; };
  };

  it("keeps the answer open until the browser or server saves the rating", async () => {
    await study(1, 2);
    const allowRatings = blockRatings();
    vi.stubGlobal("fetch", async (url, options) => {
      if (String(url).endsWith("/review")) throw new TypeError("offline");
      return serve(url, options);
    });
    await press(" ");
    await press("3");
    await shows("Couldn’t save your rating");
    await shows("Answer 1");
    await press("3");
    await shows("Answer 1");
    allowRatings();
    await press("3");
    await shows("Question 2");
  }, COLD_MS);

  it("accepts a server confirmation even when storage is full", async () => {
    await study(1, 2);
    blockRatings();
    await press(" ");
    await press("3");
    await settle(() => expect(calls).toContain("POST /cards/1/review"));
    await settle(() => expect(text()).not.toContain("Answer 1"));
    expect(text()).not.toContain("Couldn’t save your rating");
  }, COLD_MS);

  it("keeps the ID from the key press through a lost answer and reconnection", async () => {
    vi.stubGlobal("navigator", { locks: { request: (_name, job) => job() } });
    const saved = () => keptReviews(1);
    const attempts = [];
    vi.stubGlobal("fetch", async (url, options) => {
      if (String(url).endsWith("/review")) {
        attempts.push({ key: options.headers["Idempotency-Key"], queue: saved() });
        if (attempts.length === 1) throw new TypeError("reply lost");
      }
      return serve(url, options);
    });
    await study(1, 2);
    await press(" ");
    await press("3");
    await settle(() => expect(attempts).toHaveLength(1));
    const key = attempts[0].key;
    expect(key).toBeTruthy();
    expect(attempts[0].queue).toMatchObject([{ cardId: 1, rating: "good", operationId: key }]);
    expect(saved()).toEqual(attempts[0].queue);
    await now(2);
    await settle(() => expect(saved()).toEqual([]));
    expect(attempts.map(a => a.key)).toEqual([key, key]);
  }, COLD_MS);

  it("starts on a page opened there, and moves on when the open card is gone", async () => {
    await study(1, 2, 3);
    await press(" ");
    await now(2, 3);
    await settle(() => expect(text()).not.toContain("Question 1"));
    await shows("Question 2");
  }, COLD_MS);

  it("says so when none is left", async () => {
    await study(1);
    await now();
    await settle(() => expect(text()).not.toContain("Question 1"));
    expect(document.querySelector("[aria-busy]")).toBeNull();
    expect(text()).toMatch(/nothing to study|no cards|add a card/i);
  }, COLD_MS);
});
