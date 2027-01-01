// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

// A browser's storage lists its keys; the plain one of setup.js does not.
const storage = () => {
  const items = {};
  const hide = (name, value) => Object.defineProperty(items, name, { value, enumerable: false });
  hide("getItem", (key) => (Object.hasOwn(items, key) ? items[key] : null));
  hide("setItem", (key, value) => {
    items[key] = String(value);
  });
  hide("removeItem", (key) => {
    delete items[key];
  });
  return items;
};

/** The page starts: the module reads the storage once, as in a browser. */
const start = async () => {
  vi.resetModules();
  return import("../src/accountData.ts");
};
const design = () => localStorage.getItem("recall-lab:v1:design");

beforeEach(() => {
  vi.stubGlobal("localStorage", storage());
  vi.stubGlobal("sessionStorage", storage());
  const location = { reload: vi.fn() };
  vi.stubGlobal("window", { addEventListener: vi.fn(), location });
});

/** The account changes, and the page starts again. */
async function become(id, farewell) {
  const { becomeAccount } = await start();
  const reloads = becomeAccount(id, farewell);
  expect(window.location.reload).toHaveBeenCalledTimes(reloads ? 1 : 0);
  window.location.reload.mockClear();
  return start();
}

it("gives every account its own looks, words and drafts, and a guest theirs back", async () => {
  localStorage.setItem("recall-lab:v1:design", '"wine"');
  await become(1);
  expect(design()).toBeNull();
  localStorage.setItem("recall-lab:v1:design", '"olive"');
  localStorage.setItem("recall.ownWords", '["ada"]');
  localStorage.setItem("recall-lab:v1:draft.7", '{"question":"mine"}');
  await become(2);
  expect(design()).toBeNull();
  expect(localStorage.getItem("recall.ownWords")).toBeNull();
  expect(localStorage.getItem("recall-lab:v1:draft.7")).toBeNull();
  await become(1);
  expect(design()).toBe('"olive"');
  expect(localStorage.getItem("recall-lab:v1:draft.7")).toContain("mine");
  await become("guest");
  expect(design()).toBe('"wine"');
});

it("leaves what the design keeps by viewer, and the session's own entries, in place", async () => {
  localStorage.setItem("recall-lab:v1:study-days", "{}");
  localStorage.setItem("recall.csrf", "kept");
  await become(1);
  expect(localStorage.getItem("recall-lab:v1:study-days")).toBe("{}");
  expect(localStorage.getItem("recall.csrf")).toBe("kept");
});

it("does not start again for the same account", async () => {
  await become(1);
  const { becomeAccount } = await start();
  expect(becomeAccount(1)).toBe(false);
});

it("never reports a failed account handoff as the same writer", async () => {
  const { becomeAccount } = await become(1);
  vi.stubGlobal("localStorage", { setItem() { throw new Error("quota"); } });
  expect(becomeAccount(2)).toBe(true);
  expect((await import("../src/sessionEnded.ts")).storageBlocked()).toBe(true);
});

it("rejects late pagehide writes after a different tab took the draft slots", async () => {
  const account = await become(1);
  expect(account.canWriteDraft()).toBe(true);
  localStorage.setItem("recall.account.now", "2");
  expect(account.canWriteDraft()).toBe(false);
});

it("says goodbye once, after the page has started again", async () => {
  const { takeFarewell } = await become(1, { text: "Welcome back, Ada.", moment: "returned" });
  expect(takeFarewell()).toEqual({ text: "Welcome back, Ada.", moment: "returned" });
  expect(takeFarewell()).toBeNull();
});

it("drops card drafts when somebody logs out, and nothing else", async () => {
  const { dropDrafts } = await start();
  localStorage.setItem("recall-lab:v1:draft.7", "{}");
  localStorage.setItem("recall-lab:v1:design", '"day"');
  dropDrafts();
  expect(localStorage.getItem("recall-lab:v1:draft.7")).toBeNull();
  expect(design()).toBe('"day"');
});
