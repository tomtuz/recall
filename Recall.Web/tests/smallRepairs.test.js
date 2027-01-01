// @vitest-environment jsdom
// Small things a user can meet: keys, half-written formulas, long notes, odd addresses.
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import BulkPaste from "../design/projects/recall/src/components/BulkPaste.tsx";
import CardStylePicker from "../design/projects/recall/src/components/CardStylePicker.tsx";
import ConfirmDialog from "../design/projects/recall/src/components/ConfirmDialog.tsx";
import DayDetails from "../design/projects/recall/src/components/DayDetails.tsx";
import FormulaPanel from "../design/projects/recall/src/components/FormulaPanel.tsx";
import { Picture } from "../design/projects/recall/src/components/ImageRow.tsx";
import Menu from "../design/projects/recall/src/components/Menu.tsx";
import { parseBulk } from "../design/projects/recall/src/parseBulk.ts";
import { takeAccount, useRecallRoute } from "../design/projects/recall/src/route.ts";

let root;
const $ = (selector) => document.querySelector(selector);
const draw = (node) => act(async () => root.render(node));
const button = (name) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === name);
const key = (target, init) =>
  act(async () => void target.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })));
const write = (target, text) =>
  act(async () => {
    const kind = target.tagName === "TEXTAREA" ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(kind.prototype, "value").set.call(target, text);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLDialogElement.prototype.showModal = function show() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot($("#root"));
});
afterEach(() => act(async () => root.unmount()));

it("leaves Alt and an arrow to the browser while a day is open", async () => {
  const onStep = vi.fn();
  const date = new Date(2026, 11, 30);
  await draw(h(DayDetails, {
    date, summary: "No cards", content: { decks: [], parts: [], unnamed: 0 }, onClose() {}, onStep,
    before: new Date(2026, 11, 29), after: new Date(2026, 11, 31),
  }));
  await key($("dialog"), { key: "ArrowLeft", altKey: true });
  expect(onStep).not.toHaveBeenCalled();
  await key($("dialog"), { key: "ArrowLeft" });
  expect(onStep).toHaveBeenCalledWith(-1);
});

it("waits for what is being deleted", async () => {
  const onCancel = vi.fn();
  const ask = (busy) => draw(h(ConfirmDialog, { title: "Delete?", onConfirm() {}, onCancel, busy }));
  await ask(true);
  await act(async () => button("Cancel").click());
  await act(async () => void $("dialog").dispatchEvent(new Event("cancel", { cancelable: true })));
  expect(onCancel).not.toHaveBeenCalled();
  await ask(false);
  await act(async () => button("Cancel").click());
  expect(onCancel).toHaveBeenCalledOnce();
});

it("takes no formula that cannot be drawn", async () => {
  const onApply = vi.fn();
  await draw(h(FormulaPanel, { onApply, onCancel() {} }));
  await write($("input"), "\\frac{1}{");
  expect(button("Insert").disabled).toBe(true);
  await key($("input"), { key: "Enter" });
  expect(onApply).not.toHaveBeenCalled();
  await write($("input"), "\\frac{1}{2}");
  await key($("input"), { key: "Enter" });
  expect(onApply).toHaveBeenCalledOnce();
});

it("says how many more lines of a paste cannot be read", async () => {
  await draw(h(BulkPaste, { onAdd() {} }));
  await write($("textarea"), `Q :: A\n${"no answer\n".repeat(6)}`);
  expect($("#root").textContent).toContain("…and 2 more");
});

it("names a hint that is too long instead of sending it", () => {
  const read = (hint) => parseBulk(JSON.stringify([{ question: "Q", answer: "A", hint }]));
  expect(read("h".repeat(500)).cards).toHaveLength(1);
  expect(read("h".repeat(501))).toMatchObject({
    cards: [],
    problems: [{ line: 1, text: "hint is over 500 characters" }],
  });
});

it("opens a menu with either arrow", async () => {
  await draw(h(Menu, { label: "More", trigger: "…", items: [{ label: "Open", onSelect() {} }] }));
  await key($("button"), { key: "ArrowUp" });
  expect($("[role=menu]")).not.toBeNull();
});

it("names the card styles without their Reset button, and a picture without a text as decoration", async () => {
  await draw(h(CardStylePicker, { value: "", onChange() {}, onReset() {} }));
  expect($("fieldset").getAttribute("aria-label")).toBe("Card style for the whole deck");
  await draw(h(Picture, { src: "media/0123456789ab.webp" }));
  expect($("img").getAttribute("alt")).toBe("");
});

it("reads no course from a broken address and keeps what the browser remembers", async () => {
  history.replaceState({ step: 3 }, "", "#/recall?view=course&course=abc&topic=7&as=guest");
  let route;
  await draw(h(() => { route = useRecallRoute(); return null; }));
  expect([route.course, route.topic]).toEqual([null, 7]);
  expect(takeAccount()).toBe("guest");
  expect(history.state).toEqual({ step: 3 });
});
