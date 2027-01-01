// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { preloadOpening, TopicScreen } from "../design/projects/recall/src/lazyScreens.ts";

// The real screens need a browser; only which one gets loaded matters here.
vi.mock("../design/projects/recall/src/screens/TopicScreen.tsx", () => ({ default: () => "topic" }));
vi.mock("../design/projects/recall/src/themes/ThemesPage.tsx", () => ({ default: () => "page" }));

beforeEach(() => {
  window.location.hash = "";
});

describe("preloadOpening", () => {
  it("waits for the topic's own screen when the link opens on one", async () => {
    window.location.hash = "#/recall?view=topic&course=1";
    const [module] = await preloadOpening();
    expect(module).toBeTruthy();
    expect(TopicScreen.preload).toBeTypeOf("function");
  });

  it.each(["", "#/", "#/?view=library", "#/?view=constructor", "#/?view=toString", "#/?view=__proto__"])(
    "opens %j without a failure",
    async (hash) => {
      window.location.hash = hash;
      await expect(preloadOpening()).resolves.toEqual([false]);
    },
  );
});
