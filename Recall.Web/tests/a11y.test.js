// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AppBar from "../design/projects/recall/src/components/AppBar.tsx";
import Dialog from "../design/projects/recall/src/components/Dialog.tsx";
import ImageViewer from "../design/projects/recall/src/components/ImageViewer.tsx";
import Menu from "../design/projects/recall/src/components/Menu.tsx";
import StudyCard from "../design/projects/recall/src/components/StudyCard.tsx";

let root;
let opener;
const $ = (selector) => document.querySelector(selector);
const draw = (node) => act(() => root.render(node));
const fire = (target, event) => act(() => void target.dispatchEvent(event));
const key = (name, target = document.activeElement) => {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  fire(target, event);
  return event;
};
const pointer = (target) => fire(target, new Event("pointerdown", { bubbles: true }));
const release = (target) => fire(target, new Event("pointerup", { bubbles: true }));
const click = (target) => fire(target, new MouseEvent("click", { bubbles: true }));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no modal dialogs: only the open state is modelled, `close` is fired by the tests
  HTMLDialogElement.prototype.showModal = vi.fn(function show() {
    this.open = true;
  });
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  // a page longer than the window: only then does a dialog stop its scrolling
  Object.defineProperty(document.documentElement, "scrollHeight", { value: 5000, configurable: true });
  document.body.innerHTML = '<button id="opener">Open</button><div id="root"></div>';
  opener = $("#opener");
  opener.focus();
  root = createRoot($("#root"));
});

afterEach(() => act(async () => root.unmount()));

describe("Dialog", () => {
  const cancel = (options) => new Event("cancel", { cancelable: true, ...options });
  const open = (onRequestClose, props) =>
    draw(
      h(
        Dialog,
        { title: "Edit", description: "Details", onRequestClose, ...props },
        h("input", { id: "field", "data-autofocus": true }),
        h("input", { id: "file", type: "file" }),
      ),
    );

  it("is named and described, takes focus and gives it back", async () => {
    open(vi.fn());
    const dialog = $("dialog");
    expect(document.getElementById(dialog.getAttribute("aria-labelledby")).textContent).toBe("Edit");
    expect(document.getElementById(dialog.getAttribute("aria-describedby")).textContent).toBe(
      "Details",
    );
    expect($('dialog button[aria-label="Close"]')).not.toBeNull();
    expect(document.activeElement).toBe(dialog);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    expect(document.activeElement.id).toBe("field");
    expect(document.documentElement.style.overflow).toBe("hidden");
    await act(async () => root.render(null));
    expect(document.activeElement).toBe(opener);
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("focuses its first field immediately on touch devices", () => {
    vi.stubGlobal("matchMedia", (query) => ({
      matches: query === "(pointer: coarse)",
      addEventListener() {},
      removeEventListener() {},
    }));
    open(vi.fn());
    expect(document.activeElement.id).toBe("field");
  });

  it("leaves the Escape decision to the parent", () => {
    const onRequestClose = vi.fn();
    open(onRequestClose);
    const event = cancel();
    fire($("dialog"), event);
    expect(event.defaultPrevented).toBe(true);
    expect(onRequestClose.mock.calls).toEqual([["escape"]]);
    expect($("dialog").open).toBe(true);
  });

  it("comes back, focus kept, when the browser closes it despite the parent", () => {
    const onRequestClose = vi.fn();
    open(onRequestClose);
    const dialog = $("dialog");
    fire(dialog, cancel({ cancelable: false }));
    dialog.open = false;
    opener.focus();
    fire(dialog, new Event("close"));
    expect(dialog.open).toBe(true);
    expect(document.activeElement.id).toBe("field");
    expect(onRequestClose.mock.calls).toEqual([["escape"]]);
  });

  it("asks the parent when the browser closes it without a word", () => {
    const onRequestClose = vi.fn();
    open(onRequestClose);
    const dialog = $("dialog");
    fire(dialog, cancel()); // refused once: the next Escape sends no cancel event
    dialog.open = false;
    fire(dialog, new Event("close"));
    expect(dialog.open).toBe(true);
    expect(onRequestClose.mock.calls).toEqual([["escape"], ["escape"]]);
  });

  it("stays open when a file picker inside is dismissed", () => {
    const onRequestClose = vi.fn();
    open(onRequestClose);
    fire($("#file"), cancel({ bubbles: true }));
    expect(onRequestClose).not.toHaveBeenCalled();
  });

  it("closes on a backdrop click, not on a drag that starts or ends inside", () => {
    const onRequestClose = vi.fn();
    open(onRequestClose);
    for (const [from, to] of [
      ["#field", "dialog"],
      ["dialog", "#field"],
    ]) {
      pointer($(from));
      release($(to));
      click($("dialog"));
      expect(onRequestClose).not.toHaveBeenCalled();
    }
    pointer($("dialog"));
    release($("dialog"));
    click($("dialog"));
    expect(onRequestClose.mock.calls).toEqual([["backdrop"]]);
  });

  it("closes the image viewer on Escape", () => {
    const onClose = vi.fn();
    draw(h(ImageViewer, { pictures: [{ src: "data:,", alt: "Graph" }], onClose }));
    expect($("dialog").getAttribute("aria-label")).toBe("Graph");
    fire($("dialog"), cancel());
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("Menu", () => {
  const trigger = () => $('[aria-haspopup="menu"]');
  const items = () => [...document.querySelectorAll('[role="menuitem"]')];
  const show = (props) =>
    draw(
      h(Menu, {
        label: "Manage",
        trigger: "…",
        items: [{ label: "Edit" }, { label: "Copy" }, { label: "Delete" }],
        ...props,
      }),
    );

  it("ties the trigger to a named menu and focuses the first item", () => {
    show();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    const menu = document.getElementById(trigger().getAttribute("aria-controls"));
    expect(menu.getAttribute("role")).toBe("menu");
    expect(menu.getAttribute("aria-label")).toBe("Manage");
    expect(document.activeElement).toBe(items()[0]);
  });

  it("wraps with the arrows and jumps with Home and End", () => {
    show();
    trigger().focus();
    key("ArrowDown");
    key("ArrowUp");
    expect(document.activeElement).toBe(items()[2]);
    key("ArrowDown");
    expect(document.activeElement).toBe(items()[0]);
    key("End");
    expect(document.activeElement).toBe(items()[2]);
    key("Home");
    expect(document.activeElement).toBe(items()[0]);
  });

  it("closes on Escape, wherever the focus is, and refocuses the trigger", () => {
    show();
    for (const from of [() => document.activeElement, () => document.body]) {
      click(trigger());
      // prevented: a dialog around the menu must not also close
      expect(key("Escape", from()).defaultPrevented).toBe(true);
      expect($('[role="menu"]:not([inert])')).toBeNull();
      expect(document.activeElement).toBe(trigger());
    }
  });

  it("closes on a press outside, not inside", () => {
    show();
    click(trigger());
    pointer(items()[1]);
    expect($('[role="menu"]:not([inert])')).not.toBeNull();
    pointer(document.body);
    expect($('[role="menu"]:not([inert])')).toBeNull();
  });

  it("refocuses the trigger before an item acts, so a dialog it opens returns there", () => {
    let focused;
    show({ items: [{ label: "Edit", onSelect: () => (focused = document.activeElement) }] });
    click(trigger());
    click(items()[0]);
    expect(focused).toBe(trigger());
  });
});

describe("AppBar and StudyCard", () => {
  const links = { home: "#/", today: "#/t", library: "#/l", study: "#/s", profile: "#/p" };

  it("names the bar's navigation, current page and account menu", () => {
    const user = { id: 1, name: "Ada Lovelace" };
    draw(h(AppBar, { user, current: "study", due: 3, theme: "light", links, onTheme: vi.fn() }));
    const current = $('nav[aria-label="Main"] [aria-current="page"]');
    expect(current.textContent).toBe("Study3 due");
    expect($('button[aria-label="Account: Ada Lovelace"]')).not.toBeNull();
    click($('button[aria-label="Menu"]'));
    const themes = [...document.querySelectorAll('[role="menuitemradio"]')];
    expect(themes.filter((t) => t.getAttribute("aria-checked") === "true")).toHaveLength(1);
  });

  it("moves focus to the answer on reveal and back for the next card", () => {
    const card = (id, revealed) =>
      h(StudyCard, {
        card: { id, question: "Q", answer: "A" },
        position: id,
        total: 2,
        revealed,
        manageFocus: true,
      });
    draw(card(1, false));
    expect($("article").getAttribute("aria-label")).toBe("Card 1 of 2");
    expect(document.activeElement.textContent).toBe("Show answer");
    expect($("article").textContent).not.toContain("Answer");
    draw(card(1, true));
    expect(document.activeElement.textContent).toBe("Answer");
    draw(card(2, false));
    expect(document.activeElement.textContent).toBe("Show answer");
  });
});

describe("reduced motion", () => {
  const css = (path) => readFileSync(`design/projects/recall/src/${path}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("cuts every animation and transition under the theme", () => {
    const block = css("theme.module.css").split("@media (prefers-reduced-motion: reduce)")[1];
    expect(block).toMatch(/\.theme \*,\s*\.theme \*::before,\s*\.theme \*::after\s*\{/);
    for (const rule of [
      "animation-duration: 1ms",
      "animation-iteration-count: 1",
      "transition-duration: 0s",
    ])
      expect(block).toContain(`${rule} !important`);
  });
});
