import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { cleanTitle, readVideo, videoLink } from "../editor/videoAddress.ts";
import Button from "./Button.tsx";
import styles from "./VideoPanel.module.css";

type VideoPanelProps = {
  initial?: { src?: string; title?: string };
  editing?: boolean;
  autoFocus?: boolean;
  onApply: (attrs: { src: string; title: string }) => void;
  onCancel: () => void;
};

/** Adds or changes a video by its link. Only YouTube and Vimeo are accepted; the title is what
 *  the card shows (and says) before the video is played. Enter applies, Escape closes only this
 *  panel. `autoFocus={false}` (the gallery) leaves the focus where it is. */
export default function VideoPanel({
  initial = {},
  editing = false,
  autoFocus = true,
  onApply,
  onCancel,
}: VideoPanelProps) {
  const [src, setSrc] = useState(initial.src ?? "");
  const [title, setTitle] = useState(initial.title ?? "");
  const input = useRef<HTMLInputElement | null>(null);
  const id = useId();
  const video = readVideo(src);
  const bad = src.trim() !== "" && !video;

  useEffect(() => {
    if (autoFocus) input.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const apply = () => video && onApply({ src: videoLink(video), title: cleanTitle(title) });
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") onCancel();
    else if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") apply();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <fieldset className={styles.panel} aria-label="Video" onKeyDown={onKeyDown}>
      <div className={styles.content}>
        <label className={styles.label} htmlFor={`${id}-src`}>
          YouTube or Vimeo link
        </label>
        <input
          ref={input}
          id={`${id}-src`}
          className={styles.input}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://youtu.be/…"
          value={src}
          aria-invalid={bad || undefined}
          aria-describedby={bad ? `${id}-error` : undefined}
          onChange={(event) => setSrc(event.target.value)}
        />
        <label className={styles.label} htmlFor={`${id}-title`}>
          Title <span className={styles.soft}>optional</span>
        </label>
        <input
          id={`${id}-title`}
          className={styles.input}
          autoComplete="off"
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <div className={styles.foot}>
          <p id={`${id}-error`} className={styles.error} role="status">
            {bad ? "This is not a YouTube or Vimeo video link." : ""}
          </p>
          <span className={styles.actions}>
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
            <Button variant="strong" disabled={!video} onClick={apply}>
              {editing ? "Update" : "Insert"}
            </Button>
          </span>
        </div>
      </div>
    </fieldset>
  );
}
