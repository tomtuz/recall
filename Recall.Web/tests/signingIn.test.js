// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import useSigningIn from "../src/useSigningIn.ts";

const css = readFileSync("src/host.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function Page({ waits }) {
  useSigningIn(waits);
  return h("main", null, h("p", null, "a page"), h("div", { "data-session-login": "" }, h("form")));
}

it("hides everything but the log-in window while the page waits for it", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const rule = css.match(/body\[data-signing-in\][^{]*\{[^}]*\}/)[0];
  document.head.innerHTML = `<style>${rule}</style>`;
  // a window of its own beside the page, as an open menu or dialog is
  document.body.innerHTML = '<div id="root"></div><dialog open>a course</dialog>';
  const root = createRoot(document.querySelector("#root"));
  const seen = (what) => getComputedStyle(document.querySelector(what)).visibility;
  await act(async () => root.render(h(Page, { waits: false })));
  expect([seen("p"), seen("dialog")]).toEqual(["visible", "visible"]);
  await act(async () => root.render(h(Page, { waits: true })));
  expect([seen("p"), seen("dialog")]).toEqual(["hidden", "hidden"]);
  expect(document.querySelector("form").matches(rule.split("{")[0])).toBe(false);
  await act(async () => root.render(h(Page, { waits: false })));
  expect([seen("p"), seen("dialog")]).toEqual(["visible", "visible"]);
  act(() => root.unmount());
});

it("no rule of the host watches the whole page with :has()", () => {
  expect(css).not.toMatch(/(?:^|[\s,}])(?:html|body|:root|#root|\.siteframe)[^\s,{]*:has\(/);
});
