// What the recorder takes for a fault of the page.
import { afterEach, expect, it, vi } from "vitest";
import { start } from "../src/visit/faults.js";

afterEach(() => vi.unstubAllGlobals());

it("reports what broke, not a size that was told one picture later", () => {
  const page = new EventTarget();
  vi.stubGlobal("window", page);
  vi.stubGlobal("addEventListener", () => {});
  const post = vi.fn(async () => ({ ok: true }));
  const state = () => ({ page: "home", phone: false, dark: false });
  start("abcdefgh", { indexOf: () => -1 }, state, post);
  const say = (message, error = null) =>
    page.dispatchEvent(Object.assign(new Event("error"), { message, error }));
  say("ResizeObserver loop completed with undelivered notifications.");
  say("ResizeObserver loop limit exceeded");
  expect(post).not.toHaveBeenCalled();
  say("Uncaught TypeError", new TypeError("x is not a function"));
  expect(post).toHaveBeenCalledTimes(1);
});
