import { memo, useCallback, useId, useState } from "react";
import { courseIcon, ICON_GROUPS } from "../courseIcons.ts";
import useOneAtATime from "../useOneAtATime.ts";
import Button from "./Button.tsx";
import CourseMark from "./CourseMark.tsx";
import Dialog from "./Dialog.tsx";
import styles from "./IconDialog.module.css";

// Words wider than a phone's tile get a soft hyphen where they break well (this Chromium has no
// dictionary for `hyphens: auto`); a new long name needs its entry. The radio keeps the plain
// name: Chromium would keep the hyphen in it.
const BREAKS: Record<string, string> = {
  Automaton: "Auto\u00admaton",
  Hieroglyphs: "Hiero\u00adglyphs",
  Trebuchet: "Tre\u00adbuchet",
  Pomegranate: "Pome\u00adgranate",
  Stethoscope: "Stetho\u00adscope",
  Pythagoras: "Pytha\u00adgoras",
};
const breakable = (label: string) =>
  label.replace(/\S+/g, (word) => BREAKS[word] ?? word).replace(/ · /g, " ·\u00a0");

type IconOptionProps = {
  id: string | null;
  label: string;
  name: string;
  selected: boolean;
  seed?: number | string;
  scene?: string | null;
  fallback?: "shape" | "person" | string;
  onSelect: (id: string | null) => void;
};

const IconOption = memo(function IconOption({
  id,
  label,
  name,
  selected,
  seed,
  scene,
  fallback,
  onSelect,
}: IconOptionProps) {
  const text = breakable(label);
  return (
    <label className={styles.option} data-selected={selected || undefined}>
      <input
        type="radio"
        className={styles.radio}
        name={name}
        value={id ?? ""}
        checked={selected}
        onChange={() => onSelect(id)}
        data-autofocus={selected || undefined}
        aria-label={text === label ? undefined : label}
      />
      {id ? (
        <CourseMark icon={id} scene={scene} size="md" />
      ) : (
        <CourseMark seed={seed} scene={scene} fallback={fallback} size="md" />
      )}
      <span className={styles.name}>{text}</span>
    </label>
  );
});

type IconDialogProps = {
  title: React.ReactNode;
  description?: React.ReactNode;
  current?: string | null;
  seed?: number | string;
  scene?: string | null;
  fallback?: "shape" | "person" | string;
  noneHint?: string;
  saveLabel?: string;
  onSubmit: (iconId: string | null) => Promise<boolean | string> | boolean | string;
  onClose: () => void;
};

/** Choose an emblem (a course's seal, a person's picture): the current choice large beside
 *  the list, icons grouped by subject, "No icon" first (the fallback mark for `seed`). One radio
 *  group, so arrow keys move through every choice. `onSubmit(iconId | null)` resolves true or an
 *  error message. fallback: shape (courses) · person (people). */
export default function IconDialog({
  title,
  description,
  current,
  seed = 0,
  scene = null,
  fallback = "shape",
  noneHint,
  saveLabel = "Save icon",
  onSubmit,
  onClose,
}: IconDialogProps) {
  const initial = courseIcon(current)?.id ?? null;
  const [choice, setChoice] = useState<string | null>(initial);
  const { busy, run } = useOneAtATime();
  const close = () => busy || onClose(); // what is being saved is waited for
  const [error, setError] = useState("");
  const name = useId();
  const shown = courseIcon(choice);

  async function save() {
    const result = await run(() => onSubmit(choice)).catch(() => false);
    if (result === true || result === undefined) return;
    setError(typeof result === "string" && result ? result : "Could not save the icon.");
  }

  const onSelect = useCallback((id: string | null) => setChoice(id), []);

  return (
    <Dialog
      title={title}
      description={description}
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
            {saveLabel}
          </Button>
        </>
      }
    >
      <div className={styles.layout}>
        <figure className={styles.preview}>
          <CourseMark
            icon={choice ?? undefined}
            seed={seed}
            scene={scene}
            fallback={fallback}
            size="hero"
          />
          <figcaption>
            <strong>{shown?.name ?? "No icon"}</strong>
            <span>{shown?.group ?? noneHint}</span>
          </figcaption>
        </figure>
        <fieldset className={styles.choices}>
          <legend className={styles.legend}>Icon</legend>
          <div className={styles.grid}>
            <IconOption
              id={null}
              label="No icon"
              name={name}
              selected={choice === null}
              seed={seed}
              scene={scene}
              fallback={fallback}
              onSelect={onSelect}
            />
          </div>
          {ICON_GROUPS.map((group) => (
            <section key={group.label} className={styles.group} aria-label={group.label}>
              <h3 className={styles.heading}>{group.label}</h3>
              <div className={styles.grid}>
                {group.icons.map((icon) => (
                  <IconOption
                    key={icon.id}
                    id={icon.id}
                    label={icon.name}
                    name={name}
                    selected={choice === icon.id}
                    scene={scene}
                    onSelect={onSelect}
                  />
                ))}
              </div>
            </section>
          ))}
        </fieldset>
      </div>
    </Dialog>
  );
}
