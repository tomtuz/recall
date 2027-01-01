// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, createElement as h, useRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import useEdgeColor from "../src/useEdgeColor.ts";

function Page({ color }) {
  const frame = useRef(null);
  useEdgeColor(frame);
  return h("div", { ref: frame }, h("div", { style: { backgroundColor: color } }));
}

it.each([
  ["#15110e", "/manifest.webmanifest", "dark"],
  ["#fffcf5", "/manifest-day.webmanifest", "light"],
])("names the app colours of the open theme %s", async (color, href, scheme) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.matchMedia = () => ({ addEventListener() {}, removeEventListener() {} });
  document.head.innerHTML = '<link rel="manifest" href="/other" />';
  document.body.innerHTML = "<main></main>";
  const root = createRoot(document.querySelector("main"));
  await act(async () => root.render(h(Page, { color })));
  const link = document.querySelector('link[rel="manifest"]');
  await vi.waitFor(() => expect(link.getAttribute("href")).toBe(href));
  expect(document.querySelector('meta[name="color-scheme"]').content).toBe(scheme);
  const app = JSON.parse(readFileSync(`public${href}`, "utf8"));
  expect([app.theme_color, app.background_color]).toEqual([color, color]);
  expect([app.id, app.start_url]).toEqual(["/", "/"]);
  act(() => root.unmount());
});

it("writes the page's colour only when it changed", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.matchMedia = () => ({ addEventListener() {}, removeEventListener() {} });
  document.head.innerHTML = "";
  document.body.innerHTML = "<main></main>";
  const root = createRoot(document.querySelector("main"));
  await act(async () => root.render(h(Page, { color: "#15110e" })));
  const scheme = () => document.querySelector('meta[name="color-scheme"]')?.content;
  await vi.waitFor(() => expect(scheme()).toBe("dark"));
  const frame = document.querySelector("main > div");
  let count = 0;
  const writes = new MutationObserver((records) => {
    count += records.length;
  });
  for (const el of [document.head, document.body, document.documentElement, frame])
    writes.observe(el, { attributes: true, subtree: el === document.head });
  const ends = async (propertyName) => {
    const event = Object.assign(new Event("transitionend", { bubbles: true }), { propertyName });
    count = 0;
    frame.firstChild.dispatchEvent(event);
    await new Promise((done) => setTimeout(done, 20));
    return count;
  };
  expect([await ends("opacity"), await ends("background-color")]).toEqual([0, 0]);
  frame.firstChild.style.backgroundColor = "#fffcf5";
  await new Promise((done) => setTimeout(done, 20));
  expect(await ends("background-color")).toBeGreaterThan(0);
  expect(scheme()).toBe("light");
  writes.disconnect();
  act(() => root.unmount());
});
