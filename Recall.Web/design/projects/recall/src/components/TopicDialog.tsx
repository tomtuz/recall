import { type FormEvent, type MouseEvent, useState } from "react";
import useOneAtATime from "../useOneAtATime.ts";
import Button from "./Button.tsx";
import notes from "./ConfirmDialog.module.css";
import Dialog from "./Dialog.tsx";
import Field from "./Field.tsx";
import styles from "./TopicDialog.module.css";

type TopicDialogProps = {
  topic?: { title?: string; summary?: string } | null;
  onSubmit: (data: { title: string; summary: string }) => Promise<true | string | false>;
  onClose: () => void;
};

/** Create or edit a topic (title + optional one-line summary). `onSubmit` resolves true or an error. */
export default function TopicDialog({ topic = null, onSubmit, onClose }: TopicDialogProps) {
  const [title, setTitle] = useState(topic?.title ?? "");
  const [summary, setSummary] = useState(topic?.summary ?? "");
  const [error, setError] = useState("");
  const [refused, setRefused] = useState(""); // not about one field
  const { busy, run } = useOneAtATime();
  const close = () => busy || onClose(); // what is being saved is waited for

  async function submit(event?: FormEvent | MouseEvent) {
    event?.preventDefault();
    if (!title.trim()) return setError("Give the topic a title.");
    setRefused("");
    const body = { title: title.trim(), summary: summary.trim() };
    const result = await run(() => onSubmit(body)).catch(() => false as const);
    if (result !== true && result !== undefined) setRefused(result || "Could not save the topic.");
    return undefined;
  }

  return (
    <Dialog
      title={topic ? "Edit topic" : "New topic"}
      onRequestClose={close}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="strong" busy={busy} onClick={submit}>
            {topic ? "Save topic" : "Create topic"}
          </Button>
        </>
      }
    >
      <form className={styles.form} onSubmit={submit} noValidate>
        <Field
          label="Title"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setError("");
          }}
          error={error}
          required
          max={200}
          placeholder="e.g. HTTP basics"
          data-autofocus
        />
        <Field
          label="Summary"
          as="textarea"
          rows={2}
          optional
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          max={500}
          placeholder="One sentence about what this topic covers."
        />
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
