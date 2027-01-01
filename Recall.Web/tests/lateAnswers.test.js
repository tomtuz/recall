// @vitest-environment jsdom
// An answer that comes late leaves the cursor, and the words, where somebody is writing by then.
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { emptyDraft, keepWritten } from "../design/projects/recall/src/cardDraft.ts";
import CardComposer from "../design/projects/recall/src/components/CardComposer.tsx";
import InlineCreate from "../design/projects/recall/src/components/InlineCreate.tsx";
import RichField from "../design/projects/recall/src/components/RichField.tsx";
import TwoFactorPanel from "../design/projects/recall/src/components/TwoFactorPanel.tsx";

let root;
let answer;
const late = () => (answer = Promise.withResolvers()).promise;
vi.mock(import("../design/projects/recall/src/media.ts"), async (real) => ({
  ...(await real()),
  ingestImage: () => late(),
}));
const $ = (selector) => document.querySelector(selector);
const draw = (node) => act(async () => root.render(h("div", null, h("input", { id: "other" }), node)));
const press = (name) =>
  act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === name).click());
const write = (target, text) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(target, text);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const say = (field, text) => act(async () => void field.editor.commands.setContent(text));
/** The answer comes while the cursor is in `at`. */
const answered = (value, at) => {
  at.focus();
  return act(async () => {
    answer.resolve(value);
    await frame();
  });
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Range.prototype.getClientRects = () => [];
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  document.elementFromPoint = () => null;
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot($("#root"));
});
afterEach(() => act(async () => root.unmount()));

it.each([[true], ["That name is taken."]])("a new topic, answered with %s", async (result) => {
  await draw(h(InlineCreate, { label: "New topic", placeholder: "", onCreate: late }));
  for (const at of ["#other", "form input"]) {
    await write($("form input"), "HTTP");
    await act(async () => void $("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await answered(result, $(at));
    expect(document.activeElement).toBe($(at));
  }
});

it.each([[true], ["That code did not match."]])("a two-step code, answered with %s", async (result) => {
  await draw(h(TwoFactorPanel, { enabled: false, secret: "ABCD", onEnable: late, onDisable: late }));
  await press("Set up two-factor");
  const code = $("input[inputmode=numeric]");
  await write(code, "123456");
  await press("Turn on");
  await answered(result, $("#other"));
  expect(document.activeElement).toBe($("#other"));
});

it("a new card: the next one goes on, and its first words stay", async () => {
  const onAdd = vi.fn(late);
  await draw(h(CardComposer, { onAdd }));
  const [question, text] = document.querySelectorAll("[contenteditable=true]");
  await say(question, "What is HTTP?");
  await say(text, "A protocol.");
  await press("Add card");
  expect(onAdd).toHaveBeenCalledTimes(1);
  await say(question, "What is TLS?");
  await answered(true, $("#other"));
  expect(document.activeElement).toBe($("#other"));
  expect(question.textContent).toBe("What is TLS?");
  expect(text.textContent).toBe("");
});

it.each(["elsewhere", "further on", "still there"])("a picture, the cursor is %s", async (where) => {
  await draw(h(RichField, { label: "Answer", value: "One\n\nTwo", onChange() {} }));
  const field = $("[contenteditable=true]");
  const { editor } = field;
  await act(async () => {
    editor.commands.focus(4);
    await frame();
  });
  const picker = $("input[type=file]");
  Object.defineProperty(picker, "files", { value: [new File(["x"], "a.png", { type: "image/png" })] });
  await act(async () => void picker.dispatchEvent(new Event("change", { bubbles: true })));
  if (where === "further on") await act(async () => void editor.commands.setTextSelection(9));
  await answered({ src: "a.png", alt: "" }, where === "elsewhere" ? $("#other") : field);
  expect(editor.getJSON().content.filter(({ type }) => type === "imageRow")).toHaveLength(1);
  expect(document.activeElement).toBe(where === "elsewhere" ? $("#other") : field);
  const { $head } = editor.state.selection;
  if (where === "further on") expect($head.parent.textContent).toBe("Two");
});

it("keeps only what was changed after the card was sent", () => {
  const sent = { ...emptyDraft(), question: "Q", answer: "A", hint: "H" };
  expect(keepWritten(sent, sent, emptyDraft())).toEqual(emptyDraft());
  expect(keepWritten({ ...sent, question: "Next" }, sent, emptyDraft())).toEqual({ ...emptyDraft(), question: "Next" });
});
