import { createContext, useContext, useRef, useState, useSyncExternalStore } from "react";
import { resolveMedia, subscribeMedia } from "../media.ts";
import { DialogInline } from "./dialogInline.ts";
import { IconChevronLeft, IconChevronRight, IconClose, IconMinus, IconPlus } from "./Icons.tsx";
import styles from "./ImageViewer.module.css";
import useModalDialog from "./useModalDialog.ts";
import useZoomPan from "./useZoomPan.ts";

type ViewerPicture = { src: string; alt?: string };
type ImageViewerProps = {
  pictures?: ViewerPicture[];
  start?: number;
  onClose: () => void;
};

/** What a picture in card text calls to open itself: `zoom({ src, alt })`. */
export const ImageZoom = createContext<((image: ViewerPicture) => void) | null>(null);

/** A card's pictures at full size over a dark backdrop, starting with the pressed one. Wheel,
 *  pinch, + and − zoom towards the pointer; a zoomed picture is dragged; a double click goes in
 *  and out; arrows turn to the next picture. A press beside the picture, the Close button,
 *  Escape or Android's back closes it and focus returns. Keys stay here: the page behind never
 *  sees them. Inside DialogInline (the gallery) it is drawn open in place. */
export default function ImageViewer({ pictures = [], start = 0, onClose }: ImageViewerProps) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const inline = useContext(DialogInline);
  const [index, setIndex] = useState(start);
  const { src, alt = "" } = pictures[index] ?? { src: "" };
  const url = useSyncExternalStore(subscribeMedia, () => resolveMedia(src));
  const { stage, image, scale, zoomBy, reset, handlers, moved } = useZoomPan();
  useModalDialog(ref, !inline);
  const many = pictures.length > 1;

  function turn(step: number) {
    reset();
    setIndex((i) => (i + step + pictures.length) % pictures.length);
  }
  function onKeyDown(event: React.KeyboardEvent<HTMLDialogElement>) {
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "+" || event.key === "=") zoomBy(1.5);
    else if (event.key === "-") zoomBy(1 / 1.5);
    else if (event.key === "0") reset();
    else if (many && event.key === "ArrowLeft") turn(-1);
    else if (many && event.key === "ArrowRight") turn(1);
    else return;
    event.preventDefault();
  }

  return (
    <dialog
      ref={ref}
      className={styles.viewer}
      data-bare=""
      data-inline={inline || undefined}
      open={inline || undefined}
      aria-label={alt || "Image"}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (!moved() && !(event.target as Element).closest("button, img")) onClose();
      }}
      onKeyDown={onKeyDown}
    >
      <div ref={stage} className={styles.stage} data-zoomed={scale > 1 || undefined} {...handlers}>
        {url ? (
          <img ref={image} key={src} className={styles.img} src={url} alt={alt} draggable={false} />
        ) : (
          <p className={styles.caption}>Image not available</p>
        )}
      </div>
      {alt && <p className={styles.caption}>{alt}</p>}
      <div className={styles.bar}>
        {many && (
          <>
            <button
              type="button"
              aria-label="Previous picture"
              title="Previous (←)"
              onClick={() => turn(-1)}
            >
              <IconChevronLeft />
            </button>
            <span className={styles.count}>
              {index + 1} / {pictures.length}
            </span>
            <button
              type="button"
              aria-label="Next picture"
              title="Next (→)"
              onClick={() => turn(1)}
            >
              <IconChevronRight />
            </button>
          </>
        )}
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out (−)"
          disabled={scale <= 1}
          onClick={() => zoomBy(1 / 1.5)}
        >
          <IconMinus />
        </button>
        <button
          type="button"
          className={styles.scale}
          aria-label="Fit to the screen"
          title="Fit (0)"
          onClick={reset}
        >
          {Math.round(scale * 100)}%
        </button>
        <button type="button" aria-label="Zoom in" title="Zoom in (+)" onClick={() => zoomBy(1.5)}>
          <IconPlus />
        </button>
      </div>
      <button
        type="button"
        className={styles.close}
        aria-label="Close"
        title="Close (Esc)"
        data-autofocus
        onClick={onClose}
      >
        <IconClose />
      </button>
    </dialog>
  );
}
