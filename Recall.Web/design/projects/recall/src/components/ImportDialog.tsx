import { useMemo, useState } from "react";
import { AI_GUIDE, readDocument } from "../cardProtocol.ts";
import useOneAtATime from "../useOneAtATime.ts";
import Button from "./Button.tsx";
import Dialog from "./Dialog.tsx";
import Field from "./Field.tsx";
import { IconCopy, IconUpload } from "./Icons.tsx";
import styles from "./ImportDialog.module.css";

type Read = ReturnType<typeof readDocument>;
type Importable = Read & { course: NonNullable<Read["course"]> };
const importable = (read: Read | null): read is Importable => Boolean(read?.ok && read.course);

const MOST_MB = 5; // far more than the cards of one course

type ImportDialogProps = {
  onImport: (read: Importable) => Promise<unknown> | unknown;
  onCopy: (text: string, message: string) => unknown;
  onClose: () => void;
};

/** Import a whole course from a `recall.cards` document: paste it or open a file to inspect its
 *  contents and problems before anything is created. "Copy AI guide" copies the card format. */
export default function ImportDialog({ onImport, onCopy, onClose }: ImportDialogProps) {
  const [text, setText] = useState("");
  const [trouble, setTrouble] = useState("");
  const { busy, run } = useOneAtATime();
  const close = () => busy || onClose(); // what is being saved is waited for
  const read = useMemo(() => (text.trim() ? readDocument(text) : null), [text]);
  const ready = importable(read);

  async function openFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setTrouble("");
    if (file.size > MOST_MB * 1024 * 1024) {
      setTrouble(`${file.name} is over ${MOST_MB} MB. Choose a smaller file.`);
      return;
    }
    try {
      setText(await file.text());
    } catch {
      setTrouble(`${file.name} could not be read. Choose it again.`);
    }
  }

  async function submit() {
    if (!importable(read)) return;
    setTrouble("");
    await run(() => onImport(read)).catch(() =>
      setTrouble("The course could not be imported. Try again."),
    );
  }

  return (
    <Dialog
      title="Import a course"
      description="A Recall cards document from an export or an AI. Nothing is created until you import."
      size="lg"
      onRequestClose={close}
      footer={
        <>
          <Button
            variant="ghost"
            icon={<IconCopy />}
            className={styles.guide}
            onClick={() =>
              onCopy(AI_GUIDE, "AI guide copied: give it to a model with your request.")
            }
          >
            Copy AI guide
          </Button>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="strong" busy={busy} disabled={!ready} onClick={submit}>
            {importable(read)
              ? `Import ${read.cards.length} ${read.cards.length === 1 ? "card" : "cards"}`
              : "Import course"}
          </Button>
        </>
      }
    >
      <div className={styles.body}>
        <Field
          as="textarea"
          label="Document"
          rows={8}
          value={text}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
            setText(e.target.value);
            setTrouble("");
          }}
          placeholder='{ "format": "recall.cards", "version": 1, "course": { … }, "topics": [ … ] }'
          controlClassName={styles.source}
          data-autofocus
        />
        <label className={styles.file}>
          <IconUpload size={18} />
          <span>Open a .json or .md file</span>
          <input
            type="file"
            accept=".json,.md,.txt,application/json,text/markdown,text/plain"
            onChange={openFile}
          />
        </label>
        <div className={styles.preview} role="status" aria-live="polite">
          {trouble && <p className={styles.problems}>{trouble}</p>}
          {!read && !trouble && (
            <p className={styles.muted}>Paste a document to see what it holds.</p>
          )}
          {read?.course && (
            <p>
              <strong>{read.course.title}</strong> · {read.topics.length}{" "}
              {read.topics.length === 1 ? "topic" : "topics"} · {read.cards.length}{" "}
              {read.cards.length === 1 ? "card" : "cards"}
            </p>
          )}
          {read && !read.course && read.ok && (
            <p>
              This document has no course. Open the course and paste it into a topic's "Paste many"
              instead.
            </p>
          )}
          {read && read.topics.length > 0 && (
            <ul className={styles.topics}>
              {read.topics.map((t, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: two topics may share a title; the list never moves
                <li key={i}>
                  {t.title} <span className={styles.muted}>{t.cards.length}</span>
                </li>
              ))}
            </ul>
          )}
          {read && read.problems.length > 0 && (
            <ul className={styles.problems} aria-label="Problems">
              {[...new Set(read.problems.slice(0, 8))].map((p) => (
                <li key={p}>{p}</li>
              ))}
              {read.problems.length > 8 && <li>…and {read.problems.length - 8} more</li>}
            </ul>
          )}
        </div>
      </div>
    </Dialog>
  );
}
