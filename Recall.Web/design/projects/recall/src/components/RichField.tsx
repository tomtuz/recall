import { EditorContent, useEditorState } from "@tiptap/react";
import {
  type CSSProperties,
  forwardRef,
  memo,
  type ReactNode,
  useCallback,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import "katex/dist/katex.min.css";
import { insertBlock } from "../editor/blocks.ts";
import { type FormulaAt, findInserts, type VideoAt } from "../editor/commands.ts";
import useCardField from "../editor/useCardField.ts";
import { IMAGE_TYPES } from "../media.ts";
import { isBroken, onSpellingChange, type SpellingChoice } from "../spelling/checker.ts";
import useSpellMenu from "../spelling/useSpellMenu.ts";
import FormulaPanel from "./FormulaPanel.tsx";
import ImageViewer, { ImageZoom } from "./ImageViewer.tsx";
import ResizeGrip from "./ResizeGrip.tsx";
import styles from "./RichField.module.css";
import prose from "./RichProse.module.css";
import RichToolbar from "./RichToolbar.tsx";
import SlashMenu, { type SlashMenuHandle, type SlashMenuItem } from "./SlashMenu.tsx";
import SpellMenu from "./SpellMenu.tsx";
import VideoPanel from "./VideoPanel.tsx";

const hasFiles = (event: React.DragEvent) =>
  [...(event.dataTransfer?.types ?? [])].includes("Files");
const MIN_HEIGHT = 72;
const MAX_HEIGHT = 720;

/** The "/…" the caret stands behind, when it is all its line holds: { query, from, to }. */
function readSlash({ editor }: { editor: ReturnType<typeof useCardField>["editor"] }) {
  if (!editor?.isFocused) return null;
  const { $from, empty } = editor.state.selection;
  const line = $from.parent;
  if (!empty || line.type.name !== "paragraph" || editor.isActive("table")) return null;
  if (line.childCount !== 1 || $from.parentOffset !== line.content.size) return null;
  const m = /^\/([\p{L}\d]*)$/u.exec(line.textContent);
  return m && { query: m[1], from: $from.start(), to: $from.end() };
}
const sameSlash = (
  a: { query: string; from: number; to: number } | null,
  b: { query: string; from: number; to: number } | null,
) => a?.query === b?.query && a?.from === b?.from;

type PictureItem = { src: string; alt?: string };

/** Every picture of the card, in order, and the place of the pressed one. */
function picturesOf(editor: ReturnType<typeof useCardField>["editor"], src: string) {
  const pictures: PictureItem[] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name === "imageRow") pictures.push(...(node.attrs.images as PictureItem[]));
  });
  return {
    pictures,
    start: Math.max(
      0,
      pictures.findIndex((p) => p.src === src),
    ),
  };
}

/** The field's windows before it is on the page and after it has left. */
const NO_WINDOWS = {
  pickImages: () => {},
  openVideo: () => {},
  openFormula: () => {},
  correctAt: () => false,
  nextMisspelt: () => {},
};

export type RichFieldProps = {
  label?: ReactNode;
  value?: string;
  onChange?: (value: string) => void;
  max?: number;
  error?: ReactNode;
  hint?: ReactNode;
  placeholder?: string;
  required?: boolean;
  optional?: boolean;
  disabled?: boolean;
  onEnter?: () => void;
  onSave?: () => void;
  onPasteCard?: (card: { question: string; answer: string }) => boolean;
  onHelp?: () => void;
  labelHidden?: boolean;
  lang?: SpellingChoice;
  className?: string;
  compact?: boolean;
};

export type RichFieldHandle = {
  focus: () => void;
  readonly element: HTMLElement | null;
};

type PanelState =
  | { kind: "formula"; latex?: string; display?: boolean; pos?: number | null }
  | { kind: "video"; src?: string; title?: string; pos?: number | null };

/** A labelled card-text field that writes Markdown. Everything it can insert or format is in
 *  editor/commands.ts: the toolbar, "/" on an empty line and the shortcuts all offer the same;
 *  typing Markdown works too. Images arrive by drop, paste or the picker and are stored at once.
 *  With `onEnter`, plain Enter calls it (next field / submit) except inside lists, tables and
 *  code and on touch keyboards; Shift+Enter starts a new paragraph. `onPasteCard(card)` takes a
 *  copied card pasted into the empty field (true when used); `onSave` answers Ctrl+Enter;
 *  `onHelp` opens the shortcuts; `lang` is the spelling checked: both, en, lt or off;
 *  `compact` draws a phone's tools on any screen (the gallery). */
const RichField = forwardRef<RichFieldHandle, RichFieldProps>(function RichField(
  {
    label,
    value = "",
    onChange,
    max,
    error,
    hint,
    placeholder = "",
    required = false,
    optional = false,
    disabled = false,
    onEnter,
    onSave,
    onPasteCard,
    onHelp,
    labelHidden = false,
    lang = "both",
    className = "",
    compact = false,
  },
  ref,
) {
  const id = useId();
  const ids = {
    label: `${id}-label`,
    error: `${id}-error`,
    hint: `${id}-hint`,
    count: `${id}-count`,
    status: `${id}-status`,
    slash: `${id}-slash`,
    spelling: `${id}-spelling`,
  };
  const [panel, setPanel] = useState<PanelState | null>(null); // { kind: "formula" | "video", … }
  const [zoomed, setZoomed] = useState<{ pictures: PictureItem[]; start: number } | null>(null);
  const [dismissed, setDismissed] = useState<number | null>(null); // the "/" line whose menu was closed
  const [dragging, setDragging] = useState(false);
  const [height, setHeight] = useState<number | null>(null);
  const picker = useRef<HTMLInputElement | null>(null);
  const menuKeys = useRef<SlashMenuHandle | null>(null);
  const live = useRef<Parameters<typeof useCardField>[0]["live"]["current"]>({
    placeholder,
    lang,
    misspelt: styles.misspelt,
    ui: NO_WINDOWS,
  });
  const browserSpells = useSyncExternalStore(onSpellingChange, isBroken, isBroken);
  const length = value.length;
  const over = max != null && length > max;
  const attributes = {
    role: "textbox",
    "aria-multiline": "true",
    "aria-labelledby": ids.label,
    "aria-describedby": [
      error ? ids.error : null,
      !error && hint ? ids.hint : null,
      max ? ids.count : null,
      ids.status,
    ]
      .filter(Boolean)
      .join(" "),
    "aria-invalid": error || over ? "true" : "false",
    "aria-required": required ? "true" : "false",
    "aria-disabled": disabled ? "true" : "false",
    class: `${prose.prose} ${styles.surface}`,
    spellcheck: browserSpells && lang !== "off" ? "true" : "false",
    ...(lang === "en" || lang === "lt" ? { lang } : {}),
  };
  const { editor, dom, addFiles, status } = useCardField({
    value,
    disabled,
    attributes,
    lang,
    live,
  });
  const { menu: spell, openAt, openNext, correct, dismiss } = useSpellMenu(editor, lang);

  const ui = useMemo(
    () => ({
      pickImages: () => picker.current?.click(),
      openVideo: (video?: VideoAt) => setPanel({ kind: "video", ...video }),
      openFormula: (formula?: FormulaAt) => {
        if (formula) return setPanel({ kind: "formula", ...formula });
        const { from, to } = editor.state.selection;
        const latex = editor.state.doc.textBetween(from, to, " ");
        return setPanel({ kind: "formula", latex, display: false });
      },
      correctAt: openAt,
      nextMisspelt: openNext,
      help: onHelp,
    }),
    [editor, onHelp, openAt, openNext],
  );
  const zoom = useCallback(
    (picture: PictureItem) => setZoomed(picturesOf(editor, picture.src)),
    [editor],
  );

  const slash = useEditorState({ editor, selector: readSlash, equalityFn: sameSlash });
  const inserts = slash && slash.from !== dismissed ? findInserts(slash.query) : [];
  const offers = inserts.length > 0;
  if (!slash && dismissed !== null) setDismissed(null);

  // The undo library remembers the last editor typed in; without this it also kept the whole
  // closed window around it, through these ways out.
  useLayoutEffect(
    () => () => {
      live.current = { placeholder: "", lang: "off", misspelt: "", ui: NO_WINDOWS };
    },
    [],
  );
  useLayoutEffect(() => {
    live.current = {
      onChange,
      onEnter,
      onSave,
      onPasteCard,
      placeholder,
      ui,
      lang,
      misspelt: styles.misspelt,
      menu:
        offers || spell
          ? { onKey: (event: KeyboardEvent) => menuKeys.current?.onKey(event) ?? false }
          : null,
      dropped: () => setDragging(false),
      zoomSelected: (e: typeof editor) => {
        const node = (
          e.state.selection as {
            node?: { type: { name: string }; attrs: { images: PictureItem[] } };
          }
        ).node;
        if (node?.type.name !== "imageRow") return false;
        zoom(node.attrs.images[0]);
        return true;
      },
    };
  });

  function pick(item: SlashMenuItem) {
    if (!slash) return;
    editor.chain().focus().deleteRange({ from: slash.from, to: slash.to }).run();
    item.run?.(editor, ui);
  }
  function closePanel() {
    setPanel(null);
    editor?.commands.focus();
  }
  function applyFormula(latex: string, asBlock: boolean) {
    const pos = panel?.pos;
    const display = asBlock && !editor.isActive("table");
    const insert = display ? "insertBlockMath" : "insertInlineMath";
    const chain = editor.chain().focus();
    if (pos == null) chain[insert]({ latex });
    else {
      const node = editor.state.doc.nodeAt(pos);
      if (node?.type.name === (display ? "blockMath" : "inlineMath"))
        chain
          .setNodeSelection(pos)
          [display ? "updateBlockMath" : "updateInlineMath"]({ latex, pos });
      else
        chain.deleteRange({ from: pos, to: pos + (node?.nodeSize ?? 0) })[insert]({ latex, pos });
    }
    chain.run();
    setPanel(null);
  }
  function applyVideo(attrs: Record<string, unknown>) {
    if (panel?.pos == null) insertBlock(editor, { type: "videoEmbed", attrs });
    else editor.view.dispatch(editor.state.tr.setNodeMarkup(panel.pos, undefined, attrs));
    closePanel();
  }

  // TipTap's focus command waits a frame; focus the element now so the next key lands here.
  const focus = useCallback(() => {
    const element = dom();
    if (!element) return;
    element.focus({ preventScroll: true });
    editor?.commands.focus("end");
  }, [dom, editor]);
  useImperativeHandle(
    ref,
    () => ({
      focus,
      get element() {
        return dom();
      },
    }),
    [dom, focus],
  );
  const focused = useEditorState({ editor, selector: ({ editor: e }) => Boolean(e?.isFocused) });

  return (
    <div
      data-rich-field=""
      className={`${styles.field} ${className}`.trim()}
      data-invalid={error || over ? "true" : undefined}
      data-disabled={disabled || undefined}
      data-focused={focused || undefined}
    >
      <div className={labelHidden ? styles.srOnly : styles.labelRow}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: This visible text is a pointer proxy for the already-labelled contenteditable field. */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: The native label relationship and contenteditable keep the field keyboard reachable. */}
        <span id={ids.label} className={styles.label} onClick={() => editor?.commands.focus()}>
          {label}
          {required && (
            <span className={styles.required} aria-hidden="true">
              {" "}
              *
            </span>
          )}
          {optional && <span className={styles.optional}> optional</span>}
        </span>
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: This wrapper coordinates file drop and paste for the nested contenteditable; it is not an additional control. */}
      <div
        className={styles.box}
        data-dragging={dragging || undefined}
        onDragEnter={(event) => hasFiles(event) && setDragging(true)}
        onDragOver={(event) => hasFiles(event) && event.preventDefault()}
        onDragLeave={(event) =>
          !event.currentTarget.contains(event.relatedTarget as Node) && setDragging(false)
        }
        onDrop={() => setDragging(false)}
      >
        <RichToolbar editor={editor} label={label} disabled={disabled} ui={ui} compact={compact} />
        {panel && (
          <div className={styles.panel}>
            {panel.kind === "formula" ? (
              <FormulaPanel
                initial={panel.latex}
                display={panel.display}
                editing={panel.pos != null}
                onApply={applyFormula}
                onCancel={closePanel}
              />
            ) : (
              <VideoPanel
                initial={panel}
                editing={panel.pos != null}
                onApply={applyVideo}
                onCancel={closePanel}
              />
            )}
          </div>
        )}
        <ImageZoom.Provider value={zoom}>
          <EditorContent
            editor={editor}
            className={styles.content}
            style={height ? ({ "--rich-min": `${height}px` } as CSSProperties) : undefined}
          />
        </ImageZoom.Provider>
        {offers && slash && !spell && (
          <SlashMenu
            key={slash.query}
            ref={menuKeys}
            id={ids.slash}
            items={inserts}
            at={editor.view.coordsAtPos(slash.from)}
            field={editor.view.dom}
            onPick={pick}
            onClose={() => setDismissed(slash.from)}
          />
        )}
        {spell && (
          <SpellMenu
            key={spell.from}
            ref={menuKeys}
            id={ids.spelling}
            {...spell}
            at={editor.view.coordsAtPos(spell.from)}
            field={editor.view.dom}
            onCorrect={correct}
            onClose={dismiss}
          />
        )}
        {zoomed && <ImageViewer {...zoomed} onClose={() => setZoomed(null)} />}
        <ResizeGrip
          label={`Resize ${label}`}
          value={height}
          min={MIN_HEIGHT}
          max={MAX_HEIGHT}
          measure={() => dom()?.offsetHeight ?? MIN_HEIGHT}
          onChange={setHeight}
        />
        <p className={styles.drop} aria-hidden="true">
          Drop images to add them
        </p>
      </div>
      <input
        ref={picker}
        type="file"
        accept={IMAGE_TYPES.join(",")}
        multiple
        hidden
        onChange={(event) => {
          void addFiles([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      <div className={styles.meta}>
        <div className={styles.notes}>
          {error && (
            <p id={ids.error} className={styles.error}>
              {error}
            </p>
          )}
          {!error && hint && !status.text && (
            <p id={ids.hint} className={styles.hint}>
              {hint}
            </p>
          )}
          <p id={ids.status} className={status.bad ? styles.error : styles.hint} role="status">
            {status.text}
          </p>
        </div>
        {max && (
          <span id={ids.count} className={styles.count} data-over={over ? "true" : undefined}>
            {length}/{max}
          </span>
        )}
      </div>
    </div>
  );
});

export default memo(RichField);
