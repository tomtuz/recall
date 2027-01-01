import { useId, useState } from "react";
import useOneAtATime from "../useOneAtATime.ts";
import Button from "./Button.tsx";
import notes from "./ConfirmDialog.module.css";
import styles from "./CourseDialog.module.css";
import Dialog from "./Dialog.tsx";
import Field from "./Field.tsx";
import { IconGlobe, IconLock } from "./Icons.tsx";
import Segmented from "./Segmented.tsx";
import Switch from "./Switch.tsx";

const VISIBILITY = [
  { value: "Private", label: "Private", icon: <IconLock /> },
  { value: "Public", label: "Public", icon: <IconGlobe /> },
];

type CourseDialogProps = {
  course?: {
    title?: string;
    description?: string;
    visibility?: string;
    code?: string;
    promoted?: boolean;
  } | null;
  /** whose course it is, when an administrator changes somebody else's */
  owner?: string;
  /** an administrator changes it: a public course can be marked as promoted */
  mayPromote?: boolean;
  onSubmit: (body: {
    title: string;
    description: string;
    visibility: string;
    code?: string;
    promoted?: boolean;
  }) => Promise<boolean | string> | boolean | string;
  onClose: () => void;
  codeFromTitle?: (title: string) => string;
};

/** The sample library accepts a short code. The server assigns its own. */
export default function CourseDialog({
  course,
  owner,
  mayPromote = false,
  onSubmit,
  onClose,
  codeFromTitle,
}: CourseDialogProps) {
  const [title, setTitle] = useState(course?.title ?? "");
  const [description, setDescription] = useState(course?.description ?? "");
  const [visibility, setVisibility] = useState(course?.visibility ?? "Private");
  const [promoted, setPromoted] = useState(course?.promoted ?? false);
  const aboutPromoted = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [refused, setRefused] = useState(""); // not about one field
  const { busy, run } = useOneAtATime();
  const close = () => busy || onClose(); // what is being saved is waited for
  const derived = course?.code ?? (codeFromTitle?.(title) || "COURSE");

  async function submit(event?: React.SyntheticEvent) {
    event?.preventDefault();
    if (!title.trim()) {
      setError("Give the course a title.");
      return;
    }
    setRefused("");
    const body = {
      title: title.trim(),
      description: description.trim(),
      visibility,
      ...(mayPromote && { promoted: promoted && visibility === "Public" }),
      ...(codeFromTitle && { code: code.trim() || derived }),
    };
    const result = await run(() => onSubmit(body)).catch(() => false);
    if (result === true || result === undefined) return;
    setRefused(typeof result === "string" && result ? result : "Could not save the course.");
  }

  return (
    <Dialog
      title={course ? "Edit course" : "New course"}
      description={course ? undefined : "Only a title is needed — add topics and cards next."}
      onRequestClose={close}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="strong" busy={busy} onClick={submit}>
            {course ? "Save course" : "Create course"}
          </Button>
        </>
      }
    >
      <form className={styles.form} onSubmit={submit} noValidate>
        <Field
          label="Title"
          value={title}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
            setTitle(e.target.value);
            setError("");
          }}
          error={error}
          required
          max={200}
          placeholder="e.g. Web Application Design"
          data-autofocus
        />
        <Field
          label="Description"
          as="textarea"
          optional
          rows={2}
          value={description}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setDescription(e.target.value)}
          max={1000}
          placeholder="What is this course about?"
        />
        <div className={styles.row}>
          <div className={styles.group}>
            <span className={styles.label} aria-hidden="true">
              Who can see it
            </span>
            <Segmented
              label="Who can see it"
              options={VISIBILITY}
              value={visibility}
              onChange={setVisibility}
            />
            <p className={styles.hint}>
              {visibility === "Public"
                ? "Anyone can browse it and add a private copy."
                : `Only ${owner ?? "you"} and the administrators.`}
            </p>
          </div>
          {codeFromTitle && (
            <Field
              label="Short code"
              optional
              value={code}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setCode(e.target.value.toUpperCase())
              }
              max={30}
              placeholder={derived}
              hint={
                course
                  ? "Leave empty to keep the current code."
                  : "Leave empty to use the one shown."
              }
            />
          )}
        </div>
        {mayPromote && (
          <div className={styles.promote} data-off={visibility !== "Public" || undefined}>
            <Switch
              label="Promoted"
              checked={promoted}
              onChange={setPromoted}
              aria-describedby={aboutPromoted}
            />
            <p id={aboutPromoted}>Marked, and first among the public courses.</p>
          </div>
        )}
        {refused && (
          <p className={notes.error} role="alert">
            {refused}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
