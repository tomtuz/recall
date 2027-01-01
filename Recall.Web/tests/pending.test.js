// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as Api from "../src/api.ts";
import { useCardDeletes } from "../src/useCardDeletes.ts";
import { useLibrary } from "../src/useLibrary.ts";
import { flushReviews } from "../src/offline.ts";

const session = vi.hoisted(() => ({ id: 1, listeners: new Set() }));
vi.mock("../src/api.ts", () => ({
  getCurrentUser: () => session.id ? { id: session.id } : null,
  onSessionChange(listener) {
    session.listeners.add(listener);
    return () => session.listeners.delete(listener);
  },
  api: { deleteCard: vi.fn(), library: async () => ({ me: { id: 1 } }) },
  tryResumeSession: vi.fn(),
  ApiError: Error,
}));
vi.mock("../src/accountData.ts", () => ({
  becomeAccount: () => false,
  canWriteDraft: () => true,
  takeFarewell: () => null,
}));
vi.mock("../src/offline.ts", () => ({
  flushReviews: vi.fn(async () => 0),
  keptReviews: () => [],
  saveSnapshot: vi.fn(),
}));

let root, pending;
const noop = () => {};
const notify = () => session.listeners.forEach(listener => listener(Api.getCurrentUser()));
function Deletes() {
  pending = useCardDeletes(noop, noop, () => false);
  return null;
}
function Library() {
  useLibrary(noop);
  return null;
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  session.id = 1;
  root = createRoot(document.createElement("div"));
  vi.clearAllMocks();
});
afterEach(() => act(() => root.unmount()));

it("joins a card delete already sent by a hidden tab before deleting the topic", async () => {
  const held = Promise.withResolvers();
  Api.api.deleteCard.mockReturnValueOnce(held.promise);
  await act(() => root.render(createElement(Deletes)));
  act(() => pending.remove(7));
  const first = pending.flush();
  const ready = vi.fn();
  const other = pending.flush([7]).then(ready);
  await new Promise(resolve => setTimeout(resolve, 0));
  const early = ready.mock.calls.length;
  held.resolve();
  await act(async () => { await Promise.all([first, other]); });
  expect(early).toBe(0);
  expect(Api.api.deleteCard).toHaveBeenCalledOnce();
});

it("cancels the previous writer's pending deletion on account change", async () => {
  await act(() => root.render(createElement(Deletes)));
  act(() => pending.remove(7));
  session.id = 2;
  await act(async () => { notify(); await pending.flush(); });
  expect(Api.api.deleteCard).not.toHaveBeenCalled();
  expect(pending.hidden.size).toBe(0);
});

it("resumes once and flushes once even when refresh announces the session", async () => {
  const held = Promise.withResolvers();
  Api.tryResumeSession.mockImplementation(async () => { await held.promise; notify(); });
  await act(() => root.render(createElement(Library)));
  await act(async () => { window.dispatchEvent(new Event("online")); held.resolve(); });
  expect(Api.tryResumeSession).toHaveBeenCalledOnce();
  expect(flushReviews).toHaveBeenCalledOnce();
});
