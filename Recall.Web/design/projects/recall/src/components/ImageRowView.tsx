import type { NodeViewProps } from "@tiptap/react";
import { NodeViewWrapper } from "@tiptap/react";
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { IMAGE_TYPES } from "../media.ts";
import {
  IconAlignCenter,
  IconAlignLeft,
  IconAlignRight,
  IconExpand,
  IconImage,
  IconSliders,
  IconTrash,
} from "./Icons.tsx";
import { type CardImage, Picture } from "./ImageRow.tsx";
import styles from "./ImageRowView.module.css";
import { ImageZoom } from "./ImageViewer.tsx";
import { usePopupPlace } from "./Menu.tsx";

const PLACES = [
  ["left", "Left", IconAlignLeft],
  ["center", "Centre", IconAlignCenter],
  ["right", "Right", IconAlignRight],
] as const;
const SIZES = [
  ["s", "S", "Small"],
  ["m", "M", "Medium"],
  ["l", "L", "Large"],
] as const;

/** A row of images inside card text: one image or several side by side. While editing, one
 *  small corner button opens the row's options (position, size, descriptions, remove, add
 *  beside), so the pictures stay clean and nothing covers the text around them. Files
 *  dropped onto the row join it. A double click, Enter or the second corner button opens the
 *  picture at full size (ImageViewer). */
export default function ImageRowView({
  node,
  editor,
  getPos,
  updateAttributes,
  deleteNode,
  selected,
  extension,
}: NodeViewProps) {
  const { align, size, images } = node.attrs as {
    align: string;
    size: string;
    images: CardImage[];
  };
  const zoom = useContext(ImageZoom);
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLElement | null>(null);
  const toggle = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLFieldSetElement | null>(null);
  const picker = useRef<HTMLInputElement | null>(null);
  const focusAfterRemove = useRef<number | null>(null);
  const panelId = useId();
  const setImage = (i: number, patch: Partial<CardImage>) =>
    updateAttributes({ images: images.map((img, j) => (j === i ? { ...img, ...patch } : img)) });
  function remove(i: number) {
    if (images.length === 1) {
      deleteNode();
      queueMicrotask(() => {
        if (!editor.isDestroyed && editor.view.dom.isConnected) editor.commands.focus();
      });
      return;
    }
    focusAfterRemove.current = Math.min(i, images.length - 2) + 1;
    updateAttributes({ images: images.filter((_, j) => j !== i) });
  }

  useEffect(() => {
    if (!open) return undefined;
    const away = (event: PointerEvent) =>
      !wrapper.current?.contains(event.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  // The panel hangs from the corner button, which moves with the pictures (place, size, count);
  // then it is kept on screen as a menu is: above the button, or scrolled to (usePopupPlace).
  // biome-ignore lint/correctness/useExhaustiveDependencies: Alignment, size, and image count change the toggle anchor, so the open panel must remeasure after commit.
  useLayoutEffect(() => {
    if (!open || !wrapper.current || !toggle.current) return;
    const inset =
      wrapper.current.getBoundingClientRect().right - toggle.current.getBoundingClientRect().right;
    panel.current?.style.setProperty("--toggle-inset", `${inset}px`);
  }, [open, align, size, images.length]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Focus is pending only on slot removal; keying to image count avoids stealing focus after alt, alignment or size edits.
  useLayoutEffect(() => {
    const imageNumber = focusAfterRemove.current;
    if (imageNumber == null) return;
    focusAfterRemove.current = null;
    const target = panel.current?.querySelector(
      `input[aria-label="Description of image ${imageNumber}"]`,
    );
    if (target instanceof HTMLInputElement) target.focus({ preventScroll: true });
    else toggle.current?.focus({ preventScroll: true });
  }, [images.length]);
  usePopupPlace(open, toggle, panel);

  const pictures = images.map((img, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: Identical images are valid; the controlled editor slot is their reconciliation identity while attributes change or one is removed.
    <span key={`${img.src}-${i}`} className={styles.cell} data-picture={i}>
      <Picture {...img} />
    </span>
  ));

  function close() {
    setOpen(false);
    toggle.current?.focus();
  }

  return (
    <NodeViewWrapper
      ref={wrapper}
      as="figure"
      className={styles.row}
      data-align={align}
      data-size={size}
      data-selected={selected || undefined}
      data-open={open || undefined}
      data-drag-handle=""
    >
      <div className={styles.images}>
        {/* a click on a picture selects the row (ProseMirror alone would put the caret beside it) */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: This ProseMirror wrapper delegates pointer selection to the containing image row; its button remains a separate child control. */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: Keyboard image selection is provided by the editor node selection; this handler preserves click-on-picture behavior. */}
        <span
          className={styles.frame}
          onClick={(event) => {
            const target = event.target as Element;
            const pos = getPos();
            if (!target.closest("button") && typeof pos === "number")
              editor.commands.setNodeSelection(pos);
          }}
          onDoubleClick={(event) => {
            const cell = (event.target as Element).closest<HTMLElement>("[data-picture]");
            if (cell) zoom?.(images[Number(cell.dataset.picture)]);
          }}
        >
          {pictures}
          <button
            type="button"
            className={styles.toggle}
            data-first=""
            aria-label="Enlarge image"
            aria-haspopup="dialog"
            title="Enlarge (double click)"
            onClick={() => zoom?.(images[0])}
          >
            <IconExpand size={16} />
          </button>
          <button
            ref={toggle}
            type="button"
            className={styles.toggle}
            aria-label={
              images.length === 1 ? "Image options" : `Options for ${images.length} images`
            }
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((v) => !v)}
          >
            <IconSliders size={16} />
          </button>
        </span>
      </div>
      <fieldset
        ref={panel}
        id={panelId}
        className={styles.panel}
        hidden={!open}
        contentEditable={false}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          close();
        }}
      >
        <legend className={styles.srOnly}>Image options</legend>
        <div className={styles.line}>
          <fieldset className={styles.group}>
            <legend className={styles.srOnly}>Image position</legend>
            {PLACES.map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                className={styles.tool}
                aria-pressed={align === value}
                title={`Place ${label.toLowerCase()}`}
                onClick={() => updateAttributes({ align: value })}
              >
                <Icon size={16} />
                <span className={styles.srOnly}>{label}</span>
              </button>
            ))}
          </fieldset>
          <fieldset className={styles.group}>
            <legend className={styles.srOnly}>Image size</legend>
            {SIZES.map(([value, short, label]) => (
              <button
                key={value}
                type="button"
                className={styles.tool}
                aria-pressed={size === value}
                aria-label={label}
                onClick={() => updateAttributes({ size: value })}
              >
                {short}
              </button>
            ))}
          </fieldset>
        </div>
        <ul className={styles.list}>
          {images.map((img, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: Image option rows use their controlled editor slot so duplicate media records remain independently editable.
            <li key={`${img.src}-${i}`} className={styles.item}>
              <input
                className={styles.alt}
                value={img.alt}
                placeholder="Describe the image"
                aria-label={`Description of image ${i + 1}`}
                onChange={(event) => setImage(i, { alt: event.target.value })}
              />
              <button
                type="button"
                className={styles.tool}
                aria-label={`Remove image ${i + 1}${img.alt ? `: ${img.alt}` : ""}`}
                title="Remove"
                onClick={() => remove(i)}
              >
                <IconTrash size={16} />
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className={styles.add} onClick={() => picker.current?.click()}>
          <IconImage size={16} /> Add image beside
        </button>
        <input
          ref={picker}
          type="file"
          accept={IMAGE_TYPES.join(",")}
          multiple
          hidden
          onChange={(event) => {
            extension.options.addFiles?.([...(event.target.files ?? [])], { rowPos: getPos() });
            event.target.value = "";
          }}
        />
      </fieldset>
    </NodeViewWrapper>
  );
}
