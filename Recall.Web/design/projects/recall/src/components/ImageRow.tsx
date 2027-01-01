import { createContext, Suspense, useContext, useSyncExternalStore } from "react";
import { MovingPicture } from "../lazyCards.ts";
import { resolveMedia, subscribeMedia } from "../media.ts";
import { sceneFor } from "../moving.ts";
import { IconExpand } from "./Icons.tsx";
import styles from "./ImageRowView.module.css";
import { ImageZoom } from "./ImageViewer.tsx";

export type CardImage = { src: string; alt?: string };
type PictureProps = CardImage & { zoom?: ((image: CardImage) => void) | null };

/** One stored picture. With `zoom` it is a button that opens it at full size. */
export function Picture({ src, alt, zoom }: PictureProps) {
  const url = useSyncExternalStore(subscribeMedia, () => resolveMedia(src));
  if (!url)
    return (
      <span className={styles.missing} role="img" aria-label={alt || "Image not available"}>
        Image not available
      </span>
    );
  const img = (
    <img className={styles.img} src={url} alt={alt ?? ""} draggable={false} decoding="async" />
  );
  if (!zoom) return img;
  return (
    <button
      type="button"
      className={styles.zoom}
      aria-label={alt ? `Enlarge image: ${alt}` : "Enlarge image"}
      aria-haspopup="dialog"
      onClick={() => zoom({ src, alt })}
    >
      {img}
      <span className={styles.enlarge} aria-hidden="true">
        <IconExpand size={14} />
      </span>
    </button>
  );
}

/** The same picture in a studied card: one with a scene moves, any other opens at full size. */
function Shown(props: PictureProps) {
  const load = sceneFor(props.src);
  if (!load) return <Picture {...props} />;
  return (
    <Suspense fallback={<Picture {...props} />}>
      <MovingPicture src={props.src} alt={props.alt} load={load} />
    </Suspense>
  );
}

/** Only the place of the pictures is kept, none is loaded: a card that is only measured (DeckSize). */
export const PictureSpace = createContext(false);

type ImageRowProps = {
  align?: string;
  size?: string;
  images?: CardImage[];
};

/** A row of pictures as it is studied: one or several side by side, each opening full size. */
export default function ImageRow({ align = "center", size = "m", images = [] }: ImageRowProps) {
  const zoom = useContext(ImageZoom);
  if (useContext(PictureSpace)) {
    const moving = images.some(({ src }) => sceneFor(src));
    return (
      <figure className={styles.row} data-align={align} data-size={size}>
        <span
          className={styles.space}
          data-moving={moving || undefined}
          style={{ "--beside": images.length } as React.CSSProperties}
        />
      </figure>
    );
  }
  return (
    <figure className={styles.row} data-align={align} data-size={size}>
      <div className={styles.images}>
        <span className={styles.frame}>
          {images.map((img, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: The same picture may stand twice; a studied row never changes order.
            <span key={`${img.src}-${i}`} className={styles.cell}>
              <Shown {...img} zoom={zoom} />
            </span>
          ))}
        </span>
      </div>
    </figure>
  );
}
