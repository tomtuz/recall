// @vitest-environment jsdom
// Windows that save: a second press, a press too early or a file that cannot be read does no harm.
import { act, createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AuthDialog from "../design/projects/recall/src/components/AuthDialog.tsx";
import BulkPaste from "../design/projects/recall/src/components/BulkPaste.tsx";
import CourseCoverDialog from "../design/projects/recall/src/components/CourseCoverDialog.tsx";
import CourseDialog from "../design/projects/recall/src/components/CourseDialog.tsx";
import IconDialog from "../design/projects/recall/src/components/IconDialog.tsx";
import ImportDialog from "../design/projects/recall/src/components/ImportDialog.tsx";
import PartGuard from "../design/projects/recall/src/components/PartGuard.tsx";
import TagInput from "../design/projects/recall/src/components/TagInput.tsx";
import TopicDialog from "../design/projects/recall/src/components/TopicDialog.tsx";
import useZoomPan from "../design/projects/recall/src/components/useZoomPan.ts";
import { MissingPart } from "../design/projects/recall/src/onDemand.ts";
import useOneAtATime from "../design/projects/recall/src/useOneAtATime.ts";

let root;
const $ = (selector) => document.querySelector(selector);
const draw = (node) => act(async () => root.render(node));
const button = (name) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === name);
const press = (target, times = 1) =>
  act(async () => {
    for (let i = 0; i < times; i++) target.click();
  });
const write = (target, text) =>
  act(async () => {
    const kind = target.tagName === "TEXTAREA" ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(kind.prototype, "value").set.call(target, text);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
const enter = (form) =>
  act(async () => void form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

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

const course = { id: 1, title: "Web", icon: null, cover: null };
const other = () => $("input[type=radio]:not(:checked)");
const DOCUMENT = JSON.stringify({
  format: "recall.cards",
  version: 1,
  course: { title: "Web" },
  topics: [{ title: "HTTP", cards: [{ question: "Q", answer: "A" }] }],
});
const SAVING = [
  ["New course", (p) => h(CourseDialog, p), () => write($("input"), "Web"), "Create course", "Could not save the course."],
  ["New topic", (p) => h(TopicDialog, p), () => write($("input"), "HTTP"), "Create topic", "Could not save the topic."],
  ["Picture", (p) => h(CourseCoverDialog, { ...p, course }), () => press(other()), "Save picture", "Could not save the picture."],
  ["Icon", (p) => h(IconDialog, { ...p, title: "Icon" }), () => press(other()), "Save icon", "Could not save the icon."],
  [
    "Import",
    ({ onSubmit, onClose }) => h(ImportDialog, { onImport: onSubmit, onCopy() {}, onClose }),
    () => write($("textarea"), DOCUMENT),
    "Import 1 card",
    "The course could not be imported. Try again.",
  ],
];

it.each(SAVING)("%s: two presses save once, and the window waits for it", async (_, make, fill, save) => {
  const held = Promise.withResolvers();
  const onSubmit = vi.fn(() => held.promise);
  const onClose = vi.fn();
  await draw(make({ onSubmit, onClose }));
  await fill();
  await press(button(save), 2);
  if ($("form")) await enter($("form"));
  expect(onSubmit).toHaveBeenCalledOnce();
  await press(button("Cancel"));
  await act(async () => void $("dialog").dispatchEvent(new Event("cancel", { cancelable: true })));
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => held.resolve(true));
  await press(button("Cancel"));
  expect(onClose).toHaveBeenCalledOnce();
});

it.each(SAVING)("%s: a failure is said, and it can be tried again", async (_, make, fill, save, said) => {
  const onSubmit = vi.fn(() => Promise.reject(new Error("lost")));
  await draw(make({ onSubmit, onClose() {} }));
  await fill();
  await press(button(save));
  expect(document.body.textContent).toContain(said);
  await press(button(save));
  expect(onSubmit).toHaveBeenCalledTimes(2);
});

it("adds pasted cards once", async () => {
  const held = Promise.withResolvers();
  const onAdd = vi.fn(() => held.promise);
  await draw(h(BulkPaste, { onAdd }));
  await write($("textarea"), "Q :: A");
  await press(button("Add 1 card"), 2);
  expect(onAdd).toHaveBeenCalledOnce();
  await act(async () => held.resolve(true));
  expect($("textarea").value).toBe("");
});

it("runs one piece of work at a time, also after one that failed", async () => {
  let one;
  await draw(h(() => { one = useOneAtATime(); return null; }));
  const held = Promise.withResolvers();
  await act(async () => {
    const first = one.run(() => held.promise);
    expect(await one.run(() => "second")).toBeUndefined();
    held.reject(new Error("no"));
    await expect(first).rejects.toThrow("no");
    expect(await one.run(() => "third")).toBe("third");
  });
});

it("says so when a file is too large or cannot be read", async () => {
  await draw(h(ImportDialog, { onImport() {}, onCopy() {}, onClose() {} }));
  const input = $("input[type=file]");
  const open = (file) => {
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    return act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
  };
  const text = vi.fn(async () => DOCUMENT);
  await open({ name: "film.md", size: 6 * 1024 * 1024, text });
  expect(text).not.toHaveBeenCalled();
  expect($("[role=status]").textContent).toBe("film.md is over 5 MB. Choose a smaller file.");
  await open({ name: "gone.md", size: 9, text: () => Promise.reject(new Error("gone")) });
  expect($("[role=status]").textContent).toBe("gone.md could not be read. Choose it again.");
  await open({ name: "web.json", size: 9, text });
  expect($("[role=status]").textContent).toContain("Web · 1 topic · 1 card");
});

it("takes pasted tags apart and keeps no tag twice", async () => {
  let value;
  function Tags() {
    const [tags, setTags] = useState("HTTP,http");
    value = tags;
    return h(TagInput, { value: tags, onChange: setTags });
  }
  await draw(h(Tags));
  expect(document.querySelectorAll("li")).toHaveLength(1);
  await write($("input"), "rest api, Http, caching");
  expect([value, $("input").value]).toEqual(["HTTP,rest api", "caching"]);
  await write($("input"), "a, b,");
  expect([value, $("input").value]).toEqual(["HTTP,rest api,a,b", ""]);
});

it("logs in with a short password, but takes none for a new account", async () => {
  const onSubmit = vi.fn(async () => true);
  const fill = async () => {
    for (const input of document.querySelectorAll("input:not([type=checkbox])"))
      await write(input, input.type === "email" ? "ann@example.test" : "short");
    await enter($("form"));
  };
  await draw(h(AuthDialog, { key: 1, onSubmit, onClose() {} }));
  await write($("input[type=email]"), "ann@example.test");
  await enter($("form"));
  expect(document.body.textContent).toContain("Enter your password.");
  await fill();
  expect(onSubmit).toHaveBeenCalledOnce();
  await draw(h(AuthDialog, { key: 2, initialMode: "register", onSubmit, onClose() {} }));
  await fill();
  expect(onSubmit).toHaveBeenCalledOnce();
  expect(document.body.textContent).toContain("Use at least 8 characters.");
});

it("leaves the cursor in the password field when a log-in is refused meanwhile", async () => {
  const frame = () => act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  let answer;
  const onSubmit = () => (answer = Promise.withResolvers()).promise;
  await draw(h(AuthDialog, { onSubmit, onClose() {} }));
  await write($("input[type=email]"), "ann@example.test");
  await write($("input[type=password]"), "wrong");
  for (const [at, then] of [["input[type=password]", "password"], ["button[type=submit]", "email"]]) {
    await enter($("form"));
    $(at).focus();
    if (then === "email") document.activeElement.blur(); // a busy button loses the focus
    await act(async () => answer.resolve("Email or password is incorrect."));
    await frame();
    expect(document.activeElement.type).toBe(then);
  }
});

it("hears a finger beside the picture until it is let go", async () => {
  const captured = vi.fn();
  function Stage() {
    const { stage, handlers } = useZoomPan();
    return h("div", { ref: stage, id: "stage", ...handlers });
  }
  await draw(h(Stage));
  $("#stage").setPointerCapture = captured;
  await act(async () => void $("#stage").dispatchEvent(
    Object.assign(new MouseEvent("pointerdown", { bubbles: true }), { pointerId: 5 })));
  expect(captured).toHaveBeenCalledWith(5);
});

it("forgets on the next page that a part did not load", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const answer = Promise.withResolvers();
  vi.stubGlobal("fetch", vi.fn(() => answer.promise));
  let broken;
  const fail = () => {
    broken = new MissingPart("part", () => Promise.reject(new Error("lost")));
    broken.again = () => Promise.reject(new Error("lost"));
  };
  const Part = () => { if (broken) throw broken; return "fine"; };
  const page = (at) => draw(h(PartGuard, { at, key: "guard" }, h(Part, { key: at })));
  fail();
  await page("one");
  await press(button("Try again")); // asks whether the server answers: that is still open
  broken = null;
  await page("two");
  expect($("#root").textContent).toBe("fine");
  fail();
  await page("three");
  await act(async () => answer.resolve({ ok: true })); // about page one
  expect(button("Reload the page")).toBeUndefined();
  expect(button("Try again").disabled).toBe(false);
});
