import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const CSRF = "recall.csrf";
const user = (id) => ({ id, email: `u${id}@example.test`, displayName: `User ${id}`, role: "User" });
const auth = (id, n = 1) => ({
  accessToken: `access-${id}-${n}`,
  refreshToken: "",
  csrfToken: `csrf-${id}-${n}`,
  user: user(id),
});
const json = (status, body) => new Response(JSON.stringify(body), { status });
const failure = (status, code, message) => json(status, { errors: [{ code, message }] });

let Api;
let fetchMock;
const callsTo = (path) => fetchMock.mock.calls.filter(([url]) => url === `/api/v1${path}`);
const headersOf = ([, init]) => init.headers;

async function signIn(id = 1) {
  fetchMock.mockResolvedValueOnce(json(200, auth(id)));
  await Api.login(`u${id}@example.test`, "test-password");
}

beforeEach(async () => {
  // The session lives in module state, so each test loads a fresh copy.
  vi.resetModules();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("window", new EventTarget());
  // Node has its own navigator.locks: use the app's lock-free path.
  vi.stubGlobal("navigator", {});
  Api = await import("../src/api.ts");
});

describe("requests", () => {
  it("registers with the name, email and password", async () => {
    const email = "writer@example.test";
    fetchMock.mockResolvedValueOnce(json(201, auth(1)));
    expect(await Api.register(email, "sample", "Writer")).toEqual(user(1));
    expect(JSON.parse(callsTo("/auth/register")[0][1].body)).toEqual({
      email, password: "sample", displayName: "Writer",
    });
  });

  it("sends the access and CSRF tokens after a login", async () => {
    await signIn();
    fetchMock.mockResolvedValueOnce(json(200, { id: 7 }));
    expect(await Api.api.getCourse(7)).toEqual({ id: 7 });
    expect(headersOf(callsTo("/courses/7")[0])).toMatchObject({
      Authorization: "Bearer access-1-1",
      "X-CSRF-Token": "csrf-1-1",
    });
  });

  it("turns an error body into an ApiError", async () => {
    fetchMock.mockResolvedValueOnce(failure(404, "NOT_FOUND", "No such course"));
    const error = await Api.api.getCourse(9).catch((e) => e);
    expect(error).toBeInstanceOf(Api.ApiError);
    expect(error).toMatchObject({ status: 404, code: "NOT_FOUND", message: "No such course" });
  });

  it("keeps a default message when the error body is not JSON", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 502 }));
    await expect(Api.api.getCourse(9)).rejects.toThrow("Request failed (502)");
  });

  it("explains 413 responses from the API and from a proxy", async () => {
    const { failure: explain } = await import("../src/failure.ts");
    fetchMock.mockResolvedValueOnce(
      failure(413, "PAYLOAD_TOO_LARGE", "The request body is too large."),
    );
    const apiErr = await Api.api.createCourse({ title: "Big" }).catch((e) => e);
    expect(apiErr).toMatchObject({ status: 413, code: "PAYLOAD_TOO_LARGE" });
    expect(explain(apiErr)).toBe("The request body is too large.");
    expect(explain(new Api.ApiError(413, "Request failed (413)", ""))).toBe(
      "The request is too large.",
    );
  });

  it("returns undefined for 204", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await Api.api.deleteCard(3)).toBeUndefined();
  });

  it("lets a deletion outlive the page that sent it, and nothing else", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await Api.api.deleteCard(3);
    await Api.api.createCourse({ title: "Web" });
    expect(fetchMock.mock.calls.map(([, init]) => init.keepalive)).toEqual([true, false]);
  });

  it("escapes the course search and adds the scope", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: [] }));
    await Api.api.listCourses(2, 5, "a&b", "mine");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/courses?page=2&pageSize=5&search=a%26b&scope=mine");
  });

  it("joins every page of a card list", async () => {
    const page = (n) => json(200, { data: [{ id: n }], links: {}, meta: { page: n, totalPages: 3 } });
    fetchMock.mockImplementation(async (url) => page(Number(/[?&]page=(\d+)/.exec(url)[1])));
    const { data } = await Api.api.listCards(1, 2);
    expect(data.map((c) => c.id)).toEqual([1, 2, 3]);
  });
});

describe("silent refresh", () => {
  it("can resume after another tab logs in following a guest start", async () => {
    fetchMock.mockResolvedValue(json(401, {}));
    expect(await Api.tryResumeSession()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    localStorage.setItem(CSRF, "from-other-tab");
    fetchMock.mockResolvedValueOnce(json(200, auth(1)));
    expect(await Api.tryResumeSession()).toBe(true);
    expect(headersOf(callsTo("/auth/refresh")[0])["X-CSRF-Token"]).toBe("from-other-tab");
  });

  it("discards a pending resume when the other tab logs out", async () => {
    localStorage.setItem(CSRF, "stored");
    const change = (newValue) =>
      window.dispatchEvent(Object.assign(new Event("storage"), { key: CSRF, newValue }));
    change("stored");
    const held = Promise.withResolvers();
    fetchMock.mockReturnValueOnce(held.promise);
    const resuming = Api.tryResumeSession();
    localStorage.removeItem(CSRF);
    change(null);
    held.resolve(json(200, auth(1)));
    expect(await resuming).toBe(false);
    expect(await Api.tryResumeSession()).toBe(false);
    expect(Api.getCurrentUser()).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("replays the same rating ID and original body after a token refresh", async () => {
    await signIn();
    const key = crypto.randomUUID();
    fetchMock.mockResolvedValueOnce(failure(401, "UNAUTHORIZED", "Expired"));
    fetchMock.mockResolvedValueOnce(json(200, auth(1, 2)));
    fetchMock.mockResolvedValueOnce(json(200, {}));
    await Api.api.reviewCard(9, "hard", key);
    const posts = callsTo("/cards/9/review");
    expect(posts.map((call) => headersOf(call)["Idempotency-Key"])).toEqual([key, key]);
    expect(posts.map(([, options]) => JSON.parse(options.body))).toEqual([{ rating: "hard" }, { rating: "hard" }]);
    expect(headersOf(callsTo("/auth/refresh")[0])["Idempotency-Key"]).toBeUndefined();
  });

  it("never resends an unauthenticated write under a newly resumed account", async () => {
    fetchMock.mockResolvedValueOnce(failure(401, "UNAUTHORIZED", "Expired"));
    fetchMock.mockResolvedValueOnce(json(200, auth(2)));
    fetchMock.mockResolvedValueOnce(json(201, { id: 8 }));
    await expect(Api.api.createCourse({ title: "First writer" })).rejects.toMatchObject({ status: 401 });
    expect(callsTo("/courses")).toHaveLength(1);
  });

  it("sends no protected changes after expiry until the writer authenticates", async () => {
    await signIn();
    fetchMock.mockResolvedValueOnce(failure(401, "UNAUTHORIZED", "Expired"));
    await Api.refreshNow();
    fetchMock.mockResolvedValueOnce(json(201, { id: 9 }));
    await expect(Api.api.createCourse({ title: "Writer" })).rejects.toMatchObject({ status: 401 });
    expect(callsTo("/courses")).toHaveLength(0);
  });

  it("shares one refresh between concurrent 401s and replays both requests", async () => {
    await signIn();
    fetchMock.mockImplementation(async (url, init) => {
      if (url.endsWith("/auth/refresh")) return json(200, auth(1, 2));
      return init.headers.Authorization === "Bearer access-1-2"
        ? json(200, { ok: true })
        : failure(401, "UNAUTHORIZED", "Expired");
    });
    expect(await Promise.all([Api.api.getCourse(1), Api.api.getTopic(1)])).toEqual([
      { ok: true },
      { ok: true },
    ]);
    expect(callsTo("/auth/refresh")).toHaveLength(1);
  });

  it("does not refresh after a wrong password", async () => {
    fetchMock.mockResolvedValueOnce(failure(401, "INVALID_CREDENTIALS", "Wrong"));
    await expect(Api.login("a@example.test", "bad")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("signs out when the refresh token is refused", async () => {
    await signIn();
    fetchMock.mockResolvedValueOnce(failure(401, "INVALID_TOKEN", "Reused"));
    expect(await Api.refreshNow()).toBe(false);
    expect(Api.getCurrentUser()).toBeNull();
    expect(Api.getAccessToken()).toBeNull();
    expect(localStorage.getItem(CSRF)).toBeNull();
  });

  it.each([
    ["a server error", () => Promise.resolve(new Response("", { status: 503 }))],
    ["a network failure", () => Promise.reject(new TypeError("offline"))],
  ])("keeps the session on %s", async (_name, answer) => {
    await signIn();
    fetchMock.mockImplementationOnce(answer);
    expect(await Api.refreshNow()).toBe(false);
    expect(Api.getCurrentUser()).toMatchObject({ id: 1 });
  });

  describe("when the server is busy", () => {
    const busy = (seconds = "1") =>
      new Response(JSON.stringify({ errors: [{ code: "RATE_LIMITED", message: "Too many requests." }] }), {
        status: 429,
        headers: { "Retry-After": seconds },
      });
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("waits the time it names and goes on without a word", async () => {
      localStorage.setItem(CSRF, "stored");
      const seen = [];
      Api.onSessionChange((who, expired) => seen.push([who?.id, expired]));
      fetchMock.mockResolvedValueOnce(busy("3"));
      fetchMock.mockResolvedValueOnce(json(200, auth(1)));
      const resuming = Api.tryResumeSession();
      await vi.advanceTimersByTimeAsync(2900);
      expect(callsTo("/auth/refresh")).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1200);
      expect(await resuming).toBe(true);
      expect(seen).toEqual([[1, false]]);
    });

    it("replays the rating that met it", async () => {
      await signIn();
      fetchMock.mockResolvedValueOnce(failure(401, "UNAUTHORIZED", "Expired"));
      fetchMock.mockResolvedValueOnce(busy());
      fetchMock.mockResolvedValueOnce(json(200, auth(1, 2)));
      fetchMock.mockResolvedValueOnce(json(200, { ok: true }));
      const rating = Api.api.reviewCard(9, "good", "key-1");
      await vi.advanceTimersByTimeAsync(2100);
      expect(await rating).toEqual({ ok: true });
      expect(Api.getCurrentUser()).toMatchObject({ id: 1 });
    });

    it("stops waiting when the learner logs out", async () => {
      await signIn();
      fetchMock.mockResolvedValueOnce(busy("9"));
      const refreshed = Api.refreshNow();
      await vi.advanceTimersByTimeAsync(10);
      fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
      const left = Api.logout();
      await vi.advanceTimersByTimeAsync(11_000);
      expect(await refreshed).toBe(false);
      expect(await left).toBe(true);
      expect(callsTo("/auth/refresh")).toHaveLength(1);
    });

    it.each([
      ["busy for long", () => Promise.resolve(busy()), 503, 4],
      ["broken", () => Promise.resolve(new Response("", { status: 502 })), 502, 1],
      ["out of reach", () => Promise.reject(new TypeError("offline")), undefined, 1],
    ])("never asks as a visitor while it is %s", async (_name, answer, status, tries) => {
      localStorage.setItem(CSRF, "stored");
      fetchMock.mockImplementation(answer);
      const resuming = Api.tryResumeSession();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await resuming).toBe(false);
      expect(callsTo("/auth/refresh")).toHaveLength(tries);

      const reading = Api.api.library().catch((error) => error);
      await vi.advanceTimersByTimeAsync(10_000);
      expect((await reading).status).toBe(status);
      expect(callsTo("/library")).toHaveLength(0);
      expect(localStorage.getItem(CSRF)).toBe("stored");

      fetchMock.mockImplementation(async (url) =>
        json(200, url.endsWith("/auth/refresh") ? auth(1) : { me: { id: 1 } }),
      );
      await vi.advanceTimersByTimeAsync(2000);
      expect(await Api.api.library()).toEqual({ me: { id: 1 } });
    });
  });

  it("retries a 403 once with the CSRF token another tab stored", async () => {
    await signIn();
    fetchMock.mockImplementationOnce(async () => {
      localStorage.setItem(CSRF, "csrf-other-tab");
      return failure(403, "CSRF", "Mismatch");
    });
    fetchMock.mockResolvedValueOnce(json(200, auth(1, 2)));
    expect(await Api.refreshNow()).toBe(true);
    expect(callsTo("/auth/refresh").map((c) => headersOf(c)["X-CSRF-Token"])).toEqual([
      "csrf-1-1",
      "csrf-other-tab",
    ]);
  });

  it("renews with the cookie's token when the page before never read its own", async () => {
    await signIn();
    vi.stubGlobal("document", { cookie: "theme=day; recall_csrf=csrf-unread.proof" });
    fetchMock.mockResolvedValueOnce(json(200, auth(1, 2)));
    expect(await Api.refreshNow()).toBe(true);
    expect(headersOf(callsTo("/auth/refresh")[0])["X-CSRF-Token"]).toBe("csrf-unread.proof");
  });

  it("stays signed out with the cookies of a log-out that never reached the server", async () => {
    await signIn();
    vi.stubGlobal("document", { cookie: "recall_csrf=csrf-1-1" });
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    expect(await Api.logout()).toBe(false);
    expect(await Api.tryResumeSession()).toBe(false);
    expect(callsTo("/auth/refresh")).toHaveLength(0);
  });

  it("never replays a request as the account another tab signed in", async () => {
    await signIn(1);
    fetchMock.mockResolvedValueOnce(failure(401, "UNAUTHORIZED", "Expired"));
    fetchMock.mockResolvedValueOnce(json(200, auth(2)));
    await expect(Api.api.deleteCourse(5)).rejects.toThrow("Session changed");
    expect(callsTo("/courses/5")).toHaveLength(1);
    expect(Api.getCurrentUser()).toMatchObject({ id: 2 });
  });
});

describe("logout", () => {
  it("removes resume credentials before a slow logout and keeps the outgoing proof", async () => {
    await signIn();
    const hold = Promise.withResolvers();
    fetchMock.mockReturnValueOnce(hold.promise);
    const leaving = Api.logout();
    const stored = localStorage.getItem(CSRF);
    hold.resolve(new Response(null, { status: 204 }));
    await leaving;
    expect(stored).toBeNull();
    expect(headersOf(callsTo("/auth/logout")[0])["X-CSRF-Token"]).toBe("csrf-1-1");
  });

  it("clears the session and reports whether the server revoked it", async () => {
    await signIn();
    const seen = [];
    Api.onSessionChange((u) => seen.push(u));
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    expect(await Api.logout()).toBe(false);
    expect(seen).toEqual([null]);
    expect(Api.getAccessToken()).toBeNull();
    expect(localStorage.getItem(CSRF)).toBeNull();
    expect(headersOf(callsTo("/auth/logout")[0]).Authorization).toBe("Bearer access-1-1");
  });

  it("ignores a refresh that answers after the logout", async () => {
    await signIn();
    const late = Promise.withResolvers();
    fetchMock.mockReturnValueOnce(late.promise);
    const refreshed = Api.refreshNow();
    await vi.waitFor(() => expect(callsTo("/auth/refresh")).toHaveLength(1));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const loggedOut = Api.logout();
    late.resolve(json(200, auth(1, 2)));
    expect(await refreshed).toBe(false);
    expect(await loggedOut).toBe(true);
    expect(Api.getCurrentUser()).toBeNull();
  });

  it("follows a logout in another tab", async () => {
    await signIn();
    window.dispatchEvent(Object.assign(new Event("storage"), { key: CSRF, newValue: null }));
    expect(Api.getCurrentUser()).toBeNull();
    expect(Api.getAccessToken()).toBeNull();
  });

  it("tells a session that ran out from a log-out, in the other tabs too", async () => {
    const heard = [];
    Api.onSessionChange((user, expired) => heard.push([user?.id ?? null, expired]));
    const inOtherTab = (key) =>
      window.dispatchEvent(Object.assign(new Event("storage"), { key, newValue: null }));
    await signIn();
    fetchMock.mockResolvedValueOnce(failure(401, "UNAUTHORIZED", "expired"));
    expect(await Api.refreshNow()).toBe(false);
    inOtherTab(CSRF);
    await signIn();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await Api.logout();
    inOtherTab(CSRF);
    expect(heard).toEqual([
      [1, false],
      [null, true],
      [null, true],
      [1, false],
      [null, false],
      [null, false],
    ]);
  });
});

/** courseActions with a signed-in learner whose list has these topics. */
async function actionsWith(topics = []) {
  const { courseActions } = await import("../src/courseActions.ts");
  const tools = {
    ...{ state: { users: [], courses: [], topics, cards: [] }, signedIn: true, waiting: "" },
    ...{ toast: vi.fn(), reload: vi.fn(async () => {}), setDialog: vi.fn() },
    sendDeletes: vi.fn(async () => {}),
    accept: () => false,
  };
  return { tools, actions: courseActions(tools) };
}

describe("deleting what another window deleted", () => {
  it.each(["removeCourse", "removeTopic"])("%s says so and reads the list again", async (name) => {
    window.location = { hash: "" };
    const { tools, actions } = await actionsWith([{ id: 5, courseId: 1 }]);
    fetchMock.mockResolvedValueOnce(failure(404, "NOT_FOUND", "gone"));
    expect(await actions[name]({ id: 1 })).toBe(true);
    expect(tools.toast.mock.calls[0][0]).toMatch(/^This (course|topic) is already deleted\.$/);
    expect(tools.reload).toHaveBeenCalledOnce();
    expect(tools.setDialog).toHaveBeenCalledWith(null);
  }, 30_000);

  it("keeps the server's words when it refuses", async () => {
    const { tools, actions } = await actionsWith();
    fetchMock.mockResolvedValueOnce(failure(409, "CONFLICT", "Topic has cards."));
    expect(await actions.removeTopic({ id: 3 })).toMatch(/Topic has cards/);
    expect(tools.sendDeletes).toHaveBeenCalledWith(3);
    expect(tools.setDialog).not.toHaveBeenCalled();
  });
});

describe("copying a public course that its owner removed", () => {
  it("says so with the course's name and reads the list again", async () => {
    const { courseActions } = await import("../src/courseActions.ts");
    const toast = vi.fn();
    const reload = vi.fn(async () => {});
    fetchMock.mockResolvedValueOnce(failure(404, "NOT_FOUND", "Course '1' was not found."));
    const state = { users: [], courses: [], topics: [], cards: [] };
    const tools = { state, signedIn: true, waiting: "", toast, reload, setDialog: vi.fn() };
    await courseActions(tools).copyCourse({ id: 1, title: "Animal Supersenses" });
    expect(toast.mock.calls).toEqual([
      ["Animal Supersenses is no longer available.", { tone: "told" }],
    ]);
    expect(reload).toHaveBeenCalledOnce();
  }, 30_000); // the first import of the controller is slow on a busy PC
});
