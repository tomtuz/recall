import { beforeEach, describe, expect, it, vi } from "vitest";

const json = (status, body) => new Response(JSON.stringify(body), { status });
const auth = (id) => ({
  accessToken: `access-${id}`,
  refreshToken: "",
  csrfToken: `csrf-${id}`,
  user: { id, email: `u${id}@example.test`, displayName: `User ${id}`, role: "User" },
});
const DASHBOARD = { dueToday: 3, newCount: 4 };

let Api;
let Offline;
let serverFacts;
let answers; // "METHOD /path": what the server answers
let calls;

const signIn = async (id) => {
  answers["POST /auth/login"] = () => json(200, auth(id));
  await Api.login(`u${id}@example.test`, "test-password");
  calls = [];
};

beforeEach(async () => {
  vi.resetModules();
  calls = [];
  answers = {};
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("navigator", { locks: { request: (_name, job) => job() } });
  vi.stubGlobal("fetch", async (url, { method }) => {
    const call = `${method} ${String(url).replace("/api/v1", "")}`;
    calls.push(call);
    return answers[call]();
  });
  Api = await import("../src/api.ts");
  Offline = await import("../src/offline.ts");
  ({ serverFacts } = await import("../src/serverFacts.ts"));
  await signIn(1);
});

describe("facts read when somebody looks at them", () => {
  it("gives a card's dates and the account's, with one request each", async () => {
    const dates = { dueAt: "2027-01-05T08:00:00Z", lastReviewedAt: "2026-12-30T08:00:00Z", lapses: 2 };
    answers["GET /cards/7"] = () => json(200, { id: 7, question: "Q", ...dates });
    answers["GET /me"] = () => json(200, { id: 1, createdAt: "2026-09-01T08:00:00Z", courseCount: 3 });
    const facts = serverFacts(1);
    expect(calls).toEqual([]);
    expect(await facts.card(7)).toEqual(dates);
    expect(await facts.account()).toEqual({ createdAt: "2026-09-01T08:00:00Z", courseCount: 3 });
    expect(calls).toEqual(["GET /cards/7", "GET /me"]);
  });

  it("sends the ratings kept on this device before it counts today", async () => {
    Offline.queueReview(1, 7, "good");
    answers["POST /cards/7/review"] = () => json(200, {});
    answers["GET /me/dashboard"] = () => json(200, DASHBOARD);
    expect(await serverFacts(1).today()).toEqual({ review: 3, fresh: 4 });
    expect(calls).toEqual(["POST /cards/7/review", "GET /me/dashboard"]);
    expect(Offline.keptReviews(1)).toEqual([]);
  });

  it("counts nothing while a rating cannot be sent", async () => {
    Offline.queueReview(1, 7, "good");
    answers["POST /cards/7/review"] = () => json(503, {});
    await expect(serverFacts(1).today()).rejects.toThrow("not sent");
    expect(calls).toEqual(["POST /cards/7/review"]);
    expect(Offline.keptReviews(1)).toHaveLength(1);
  });

  it("shows a card as answered here while its rating waits", () => {
    Offline.queueReview(1, 7, "good");
    Offline.queueReview(2, 8, "good");
    const cards = [7, 8].map((id) => ({ id, dueInDays: 0 }));
    const answered = (card) => ({ ...card, dueInDays: 4 });
    expect(Offline.withKept(cards, Offline.keptReviews(1), answered)).toEqual([
      { id: 7, dueInDays: 4 },
      { id: 8, dueInDays: 0 },
    ]);
  });

  it("puts two ratings of one card on top of each other, as the server will", () => {
    Offline.queueReview(1, 7, "again");
    Offline.queueReview(1, 7, "good");
    const rate = (card, rating) => ({ ...card, reps: card.reps + 1, past: [...card.past, rating] });
    const [card] = Offline.withKept([{ id: 7, reps: 0, past: [] }], Offline.keptReviews(1), rate);
    expect(card).toEqual({ id: 7, reps: 2, past: ["again", "good"] });
  });

  it("asks nothing for an account that is no longer signed in", async () => {
    const facts = serverFacts(1);
    await signIn(2);
    for (const ask of [() => facts.card(7), facts.account, facts.today])
      await expect(ask()).rejects.toMatchObject({ status: 401 });
    expect(calls).toEqual([]);
  });

  it("drops an answer that comes after the account changed", async () => {
    const late = Promise.withResolvers();
    answers["GET /me"] = () => late.promise;
    const asked = serverFacts(1).account();
    const refused = expect(asked).rejects.toMatchObject({ status: 401 });
    await signIn(2);
    late.resolve(json(200, { id: 1, createdAt: "2026-09-01T08:00:00Z", courseCount: 3 }));
    await refused;
  });
});
