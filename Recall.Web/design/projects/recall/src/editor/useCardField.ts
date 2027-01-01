// The editor behind RichField: what a card may hold plus how it behaves while written (keys,
// paste, drop, pictures, spelling). RichField draws around it.
import { type Editor, Extension } from "@tiptap/core";
import { Placeholder } from "@tiptap/extensions";
import type { Node as PmNode } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { ReactNodeViewRenderer, useEditor } from "@tiptap/react";
import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import CodeBlockView from "../components/CodeBlockView.tsx";
import ImageRowView from "../components/ImageRowView.tsx";
import VideoEmbedView from "../components/VideoEmbedView.tsx";
import { IMAGE_TYPES, ingestImage } from "../media.ts";
import { BlockGaps, editorMarkdown, isGapFill } from "../richEditing.ts";
import { cardExtensions } from "../richSchema.ts";
import { recheck, type SpellingChoice } from "../spelling/checker.ts";
import { spellPlugin } from "../spelling/plugin.ts";
import { writingElsewhere } from "../writingElsewhere.ts";
import { holdPlace, insertBlock, keepInView } from "./blocks.ts";
import { cleanHtml, copiedText, pasteInto } from "./clipboard.ts";
import { type EditorUi, FIELD_KEYS, type VideoAt } from "./commands.ts";
import { comboOf, isTyping } from "./keys.ts";

type FieldStatus = { text: string; bad: boolean };
type DropTarget = { pos?: number; rowPos?: number };
type CardFieldLive = {
  onChange?: (markdown: string) => void;
  onEnter?: () => void;
  onSave?: () => void;
  onPasteCard?: (card: { question: string; answer: string }) => boolean;
  placeholder: string;
  ui: EditorUi & { correctAt: (pos: number, options?: { touch?: boolean }) => boolean };
  menu?: { onKey: (event: KeyboardEvent) => boolean } | null;
  lang: SpellingChoice;
  misspelt: string;
  dropped?: () => void;
  zoomSelected?: (editor: Editor) => boolean;
};

type UseCardFieldOptions = {
  value: string;
  disabled?: boolean;
  attributes: Record<string, string>;
  lang: SpellingChoice;
  live: MutableRefObject<CardFieldLive>;
};

const NOTHING: FieldStatus = { text: "", bad: false };
const CARET_MARGIN = 12;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
// A touch-first device types on a screen keyboard, where Enter means a new line, as everywhere else.
const touchKeyboard = () =>
  typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
const ownControls = {
  stopEvent: ({ event }: { event: Event }) =>
    event.type !== "dragstart" &&
    (event.target as Element | null)?.closest?.("input, button, select, iframe") != null,
};

/** ProseMirror scrolls the caret into view by its own measure, blind to what covers the edges:
 *  the field's own tools, and a dialog's sticky head and foot (its scroll-padding, set by
 *  Dialog). Clear them first; ProseMirror then finds the caret in view and does the rest. */
function clearEdges(view: EditorView) {
  clearDialog(view);
  const bar = view.dom.closest("[data-rich-field]")?.querySelector('[role="toolbar"]');
  if (!bar || view.state.selection instanceof NodeSelection) return false;
  const edge = bar.getBoundingClientRect().bottom;
  if (edge <= view.dom.getBoundingClientRect().top) return false; // the text is not under it
  const hidden = edge + CARET_MARGIN - view.coordsAtPos(view.state.selection.head, 1).top;
  let scroller = bar.parentElement;
  while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY))
    scroller = scroller.parentElement;
  if (hidden > 0 && scroller) scroller.scrollTop -= hidden;
  return false;
}
function clearDialog(view: EditorView) {
  const dialog = view.dom.closest("dialog");
  if (!dialog || view.state.selection instanceof NodeSelection) return;
  const scroller = dialog.querySelector<HTMLElement>(":scope > [data-sheet]") ?? dialog;
  const caret = view.coordsAtPos(view.state.selection.head, 1);
  const pad = getComputedStyle(scroller);
  const top = scroller.getBoundingClientRect().top + scroller.clientTop;
  const above = top + (parseFloat(pad.scrollPaddingTop) || 0) + CARET_MARGIN - caret.top;
  const below =
    caret.bottom -
    (top + scroller.clientHeight - (parseFloat(pad.scrollPaddingBottom) || 0) - CARET_MARGIN);
  if (above > 0) scroller.scrollTop -= above;
  else if (below > 0) scroller.scrollTop += below;
}

/** `live` is a ref of what may change between renders: { onChange, onEnter, onSave, onPasteCard,
 *  placeholder, ui, menu, lang, misspelt (a class), dropped, zoomSelected }. Returns { editor, dom,
 *  addFiles, status }. */
export default function useCardField({
  value,
  disabled,
  attributes,
  lang,
  live,
}: UseCardFieldOptions) {
  const [status, setStatus] = useState<FieldStatus>(NOTHING);
  const emitted = useRef(value);
  const addFiles = useRef<((files: File[], where?: DropTarget) => Promise<void>) | null>(null);
  const self = useRef<Editor | null>(null);

  const extensions = useMemo(
    () => [
      ...cardExtensions({
        math: {
          onClick: (node: PmNode, pos: number) =>
            live.current.ui.openFormula({
              latex: node.attrs.latex,
              display: node.type.name === "blockMath",
              pos,
            }),
        },
        code: { addNodeView: () => ReactNodeViewRenderer(CodeBlockView) },
        image: {
          addOptions: () => ({
            addFiles: (files: File[], where?: DropTarget) => addFiles.current?.(files, where),
          }),
          addNodeView: () => ReactNodeViewRenderer(ImageRowView, ownControls),
        },
        video: {
          addOptions: () => ({ edit: (video: VideoAt) => live.current.ui.openVideo(video) }),
          addNodeView: () => ReactNodeViewRenderer(VideoEmbedView, ownControls),
        },
      }),
      // Show the field's example only when the entire editor is empty; never on blank lines.
      Placeholder.configure({
        placeholder: ({ editor: e }) => (e.isEmpty ? live.current.placeholder : ""),
      }),
      BlockGaps,
      Extension.create({
        name: "spelling",
        addProseMirrorPlugins: () => [spellPlugin(() => live.current)],
      }),
      Extension.create({
        name: "cardKeys",
        priority: 1000,
        addKeyboardShortcuts: () => ({
          Enter: ({ editor: e }) => {
            if (live.current.zoomSelected?.(e)) return true;
            const next = live.current.onEnter;
            const stays = ["codeBlock", "listItem", "table"].some((name) => e.isActive(name));
            if (!next || touchKeyboard() || stays) return false;
            next();
            return true;
          },
          Space: ({ editor: e }) => Boolean(live.current.zoomSelected?.(e)),
          // Where Enter moves on, Shift+Enter does what Enter normally does: a new paragraph
          // (so `- `, `> ` and ``` shortcuts work on it), a list item, or a line in code.
          "Shift-Enter": ({ editor: e }) =>
            !!live.current.onEnter &&
            !e.isActive("table") &&
            e.commands.first(({ commands }) => [
              () => commands.newlineInCode(),
              () => commands.splitListItem("listItem"),
              () => commands.createParagraphNear(),
              () => commands.liftEmptyBlock(),
              () => commands.splitBlock(),
            ]),
          "Mod-Enter": () => true, // the form saves; the editor must not also split a block
        }),
      }),
    ],
    [live],
  );

  const editor = useEditor({
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    content: value,
    contentType: "markdown",
    editable: !disabled,
    extensions,
    editorProps: {
      attributes,
      // AltGr writes a sign (Lithuanian digits): the browser types it, no shortcut may take it
      handleDOMEvents: {
        keydown: (_view, event) => isTyping(event) && !event.isComposing,
        contextmenu(view, event) {
          if (event.shiftKey) return false; // the browser's own menu
          if ((event as PointerEvent).pointerType === "touch") return false; // a long press selects and pastes
          const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
          if (!at || !live.current.ui.correctAt(at.pos)) return false;
          event.preventDefault();
          return true;
        },
        click(view, event) {
          if ((event as PointerEvent).pointerType !== "touch") return false;
          const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
          if (at) live.current.ui.correctAt(at.pos, { touch: true });
          return false;
        },
      },
      handleKeyDown(view, event) {
        if (live.current.menu?.onKey(event)) return true;
        const combo = comboOf(event);
        if (combo === "Mod+Enter") {
          if (!event.repeat) live.current.onSave?.();
          return true; // never a new line too
        }
        const found = FIELD_KEYS.get(combo);
        if (found) {
          event.preventDefault();
          if (self.current) found.run?.(self.current, live.current.ui);
          return true;
        }
        // ProseMirror cancels Escape's default, so a surrounding <dialog> would never get its
        // cancel event; hand it on so Escape still asks the dialog to close.
        if (event.key !== "Escape") return false;
        view.dom.closest("dialog[open]")?.dispatchEvent(new Event("cancel", { cancelable: true }));
        return true;
      },
      handleDrop(view, event, _slice, moved) {
        if (moved || !event.dataTransfer?.files?.length) return false;
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        const row =
          at && at.inside >= 0 && view.state.doc.nodeAt(at.inside)?.type.name === "imageRow"
            ? at.inside
            : null;
        event.preventDefault();
        live.current.dropped?.();
        void addFiles.current?.(
          [...event.dataTransfer.files],
          row != null ? { rowPos: row } : { pos: at?.pos },
        );
        return true;
      },
      handlePaste(_view, event) {
        const own = self.current;
        if (!own) return false;
        keepInView(own);
        return pasteInto(own, event, {
          addFiles: (files: File[]) => addFiles.current?.(files),
          say: (text: string) => setStatus({ text, bad: false }),
          pasteCard: (card: { question: string; answer: string }) =>
            own.isEmpty && live.current.onPasteCard?.(card),
        });
      },
      transformPastedHTML: cleanHtml,
      clipboardTextSerializer: (slice) => copiedText(self.current, slice),
      handleScrollToSelection: clearEdges,
    },
    onUpdate: ({ editor: e, transaction }) => {
      if (isGapFill(transaction)) return;
      const md = editorMarkdown(e);
      emitted.current = md;
      setStatus((s) => (s.text && !s.bad ? NOTHING : s)); // said once, gone with the next change
      live.current.onChange?.(md);
    },
  });
  useLayoutEffect(() => {
    self.current = editor;
    addFiles.current = async (files, { pos, rowPos }: DropTarget = {}) => {
      const images = files.filter((f) => IMAGE_TYPES.includes(f.type));
      if (!images.length)
        return setStatus({
          text: "Only PNG, JPEG, WebP, GIF or AVIF images can be added.",
          bad: true,
        });
      setStatus({ text: `Adding ${plural(images.length, "image")}…`, bad: false });
      const letGo = editor && holdPlace(editor, rowPos ?? pos); // the writing goes on meanwhile
      const before = editor?.state.selection;
      const results = await Promise.allSettled(images.map(ingestImage));
      const place = letGo?.();
      const added = results
        .filter((r) => r.status === "fulfilled")
        .map((r) => ({ src: r.value.src, alt: r.value.alt }));
      const failed = results.filter((r) => r.status === "rejected");
      if (added.length && editor && !editor.isDestroyed) {
        const row = rowPos != null && place != null ? editor.state.doc.nodeAt(place) : null;
        const elsewhere = writingElsewhere(editor.view.dom);
        const node = { type: "imageRow", attrs: { align: "center", size: "m", images: added } };
        if (place != null && row?.type.name === "imageRow")
          editor.view.dispatch(
            editor.state.tr.setNodeMarkup(place, undefined, {
              ...row.attrs,
              images: [...row.attrs.images, ...added],
            }),
          );
        else if (editor.isActive("table") && place == null) insertBlock(editor, node, !elsewhere);
        else {
          const { selection } = editor.state;
          const chain = editor.chain();
          if (!elsewhere) chain.focus();
          // whoever went on writing meanwhile keeps the caret where it is
          const updateSelection = before?.eq(selection) ?? true;
          chain.insertContentAt(place ?? selection.to, node, { updateSelection }).run();
        }
        keepInView(editor);
      }
      if (failed.length) {
        const why = failed[0].reason?.message ?? "An image could not be added.";
        const some = `Added ${plural(added.length, "image")}, ${failed.length} not added. ${why}`;
        setStatus({ text: added.length ? some : why, bad: true });
      } else
        setStatus({
          text: `Added ${plural(added.length, "image")}. Add a description under ${added.length === 1 ? "it" : "each"} for screen readers.`,
          bad: false,
        });
      return undefined;
    };
  });

  // Outside edits (the composer clearing after an add) replace the content; our own echoes do not.
  // After the effect, not in it: new node views flushSync, which React refuses mid-commit.
  useEffect(() => {
    if (!editor || value === emitted.current) return;
    emitted.current = value;
    queueMicrotask(
      () =>
        !editor.isDestroyed &&
        editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false }),
    );
  }, [editor, value]);

  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);

  const attrKey = JSON.stringify(attributes);
  useEffect(() => {
    if (editor)
      editor.setOptions({
        editorProps: { ...editor.options.editorProps, attributes: JSON.parse(attrKey) },
      });
  }, [editor, attrKey]);

  // TipTap 3's view throws until the editor is mounted (a screen still rendering); isDestroyed
  // is true until then, so every read of the DOM goes through this.
  const dom = useCallback(() => (editor && !editor.isDestroyed ? editor.view.dom : null), [editor]);

  // A soft keyboard can resize the viewport after ProseMirror has already placed the caret.
  useEffect(() => {
    if (!editor) return undefined;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (editor.isDestroyed || !editor.view.hasFocus()) return;
        const view = editor.view;
        const dialog = view.dom.closest("dialog");
        const field = view.dom.closest<HTMLElement>("[data-focused]");
        if (
          !dialog &&
          field?.closest('form[aria-label="Card"]') &&
          innerHeight < 520 &&
          field.offsetHeight < innerHeight - 130
        ) {
          field.scrollIntoView({ block: "center", behavior: "instant" });
        }
        const scroller = dialog?.querySelector<HTMLElement>(":scope > [data-sheet]") ?? dialog;
        if (scroller && scroller.clientHeight < 520) {
          const inset = parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0;
          if (
            field &&
            field.getBoundingClientRect().height <=
              scroller.clientHeight -
                inset -
                (parseFloat(getComputedStyle(scroller).scrollPaddingBottom) || 0)
          ) {
            scroller.scrollTop +=
              field.getBoundingClientRect().top - scroller.getBoundingClientRect().top - inset - 6;
          }
        }
        clearEdges(view);
        const viewport = window.visualViewport;
        const bottom = viewport ? viewport.offsetTop + viewport.height : innerHeight;
        const covered = view.coordsAtPos(view.state.selection.head).bottom + 32 - bottom;
        if (covered <= 0) return;
        for (let el = view.dom.parentElement; el; el = el.parentElement) {
          if (
            el.scrollHeight <= el.clientHeight ||
            !/auto|scroll/.test(getComputedStyle(el).overflowY)
          )
            continue;
          el.scrollTop += covered;
          break;
        }
      });
    };
    const changed = () => {
      if (touchKeyboard() && innerHeight < 600) fit();
    };
    editor.on("update", changed);
    window.addEventListener("resize", fit);
    window.visualViewport?.addEventListener("resize", fit);
    editor.on("focus", fit);
    const observer = new ResizeObserver(fit);
    const mounted = requestAnimationFrame(() => {
      const field = dom();
      const footer = field?.closest("dialog")?.querySelector("footer");
      if (footer) observer.observe(footer);
      for (let el = field?.parentElement; el; el = el.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(el).overflowY)) observer.observe(el);
      }
    });
    return () => {
      cancelAnimationFrame(mounted);
      editor.off("focus", fit);
      editor.off("update", changed);
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", fit);
      window.visualViewport?.removeEventListener("resize", fit);
    };
  }, [editor, dom]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another language, every word anew
  useEffect(recheck, [lang]);

  const add = useCallback(
    (files: File[], where?: DropTarget) => addFiles.current?.(files, where),
    [],
  );
  return { editor, dom, addFiles: add, status };
}
