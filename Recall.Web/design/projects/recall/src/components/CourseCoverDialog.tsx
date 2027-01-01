import { memo, useCallback, useId, useState } from "react";
import { coverSrc, coverSrcSet, PAINTINGS, SCENE_NAMES, sceneFor } from "../covers.ts";
import sizedPicture from "../sizedPicture.ts";
import useOneAtATime from "../useOneAtATime.ts";
import BookCover from "./BookCover.tsx";
import Button from "./Button.tsx";
import styles from "./CourseCoverDialog.module.css";
import Dialog from "./Dialog.tsx";

type CourseCoverDialogProps = {
  course: { id: number | string; title: string; icon?: string | null; cover?: string | null };
  onSubmit: (scene: string) => Promise<boolean | string> | boolean | string;
  onClose: () => void;
};

type CoverOptionProps = {
  scene: string;
  name: string;
  selected: boolean;
  onSelect: (scene: string) => void;
};

const CoverOption = memo(function CoverOption({
  scene,
  name,
  selected,
  onSelect,
}: CoverOptionProps) {
  return (
    <label className={styles.option} data-selected={selected || undefined}>
      <input
        type="radio"
        className={styles.radio}
        name={name}
        value={scene}
        checked={selected}
        onChange={() => onSelect(scene)}
        data-autofocus={selected || undefined}
      />
      <img
        className={styles.picture}
        ref={sizedPicture(coverSrc(scene), coverSrcSet(scene), "8rem")}
        alt=""
        decoding="async"
      />
      <span className={styles.name}>{SCENE_NAMES[scene]}</span>
    </label>
  );
});

/** Choose the painting on a course's book: the book large at the left as it will look, every
 *  painting beside it. One radio group, so the arrow keys go through them.
 *  `onSubmit(scene)` resolves true or an error message. */
export default function CourseCoverDialog({ course, onSubmit, onClose }: CourseCoverDialogProps) {
  const initial = sceneFor(course);
  const [choice, setChoice] = useState(initial);
  const { busy, run } = useOneAtATime();
  const close = () => busy || onClose(); // what is being saved is waited for
  const [error, setError] = useState("");
  const name = useId();
  const onSelect = useCallback((scene: string) => setChoice(scene), []);

  async function save() {
    const result = await run(() => onSubmit(choice)).catch(() => false);
    if (result === true || result === undefined) return;
    setError(typeof result === "string" && result ? result : "Could not save the picture.");
  }

  return (
    <Dialog
      title="Picture on the book"
      size="lg"
      className={styles.dialog}
      onRequestClose={close}
      footer={
        <>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="strong" busy={busy} disabled={choice === initial} onClick={save}>
            Save picture
          </Button>
        </>
      }
    >
      <div className={styles.layout}>
        <div className={styles.preview}>
          <div className={styles.book}>
            <BookCover course={{ ...course, cover: choice }} />
          </div>
        </div>
        <fieldset className={styles.choices}>
          <legend className={styles.legend}>Picture</legend>
          {PAINTINGS.map((scene) => (
            <CoverOption
              key={scene}
              scene={scene}
              name={name}
              selected={choice === scene}
              onSelect={onSelect}
            />
          ))}
        </fieldset>
      </div>
    </Dialog>
  );
}
