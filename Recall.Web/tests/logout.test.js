// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as Api from "../src/api.ts";
import { keptReviews, queueReview } from "../src/offline.ts";
import useRecallApp from "../src/useRecallApp.ts";

const farewell = vi.hoisted(() => vi.fn());
const member = { id: 1, name: "Learner", role: "User" };
vi.mock("../src/useLibrary.ts", () => ({
  useLibrary: () => ({
    library: { me: member, users: [member], courses: [], topics: [], cards: [] },
    changeAccount: async (work, next) => farewell(...next(await work())),
  }),
}));

let root, page;
function Page() {
  page = useRecallApp();
  return null;
}

beforeEach(async () => {
  farewell.mockClear();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", async () => Response.json({ user: member, accessToken: "fixture" }));
  await Api.login("learner@example.test", "fixture");
  root = createRoot(document.createElement("div"));
  await act(() => root.render(createElement(Page)));
});
afterEach(() => {
  vi.useRealTimers();
  act(() => root.unmount());
});

it("keeps waiting ratings until the learner chooses to discard them offline", async () => {
  queueReview(1, 7, "good");
  const offline = vi.fn().mockRejectedValue(new TypeError("offline"));
  vi.stubGlobal("fetch", offline);
  await act(() => page.app.logout());
  const notice = page.toasts.now().at(-1);
  expect(notice.text).toContain("discard unsent ratings");
  expect(notice.action.label).toBe("Log out anyway");
  expect(offline).not.toHaveBeenCalled();
  expect(keptReviews(1)).toHaveLength(1);
  expect(Api.getCurrentUser()?.id).toBe(1);
  await act(() => notice.action.onSelect());
  expect(Api.getCurrentUser()).toBeNull();
  expect(keptReviews(1)).toEqual([]);
  expect(farewell).toHaveBeenCalledWith("guest", { text: "Logged out on this device. The server didn’t confirm." });
});

it("can leave without a reply", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  await act(async () => {
    const leaving = page.app.logout();
    await vi.advanceTimersByTimeAsync(5000);
    await leaving;
  });
  expect(Api.getCurrentUser()).toBeNull();
  expect(farewell).toHaveBeenCalledWith("guest", { text: expect.stringContaining("didn’t confirm") });
});

it("logs out directly when synced and reports confirmation", async () => {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 204 }));
  await act(() => page.app.logout());
  expect(farewell).toHaveBeenCalledWith("guest", { text: "Logged out." });
});
