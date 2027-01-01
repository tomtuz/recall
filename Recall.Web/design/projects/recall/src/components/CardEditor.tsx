import { useEffect, useMemo, useRef, useState } from "react";
import { countWords, draftFrom, emptyDraft, isDirty, normalize, validate } from "../cardDraft.ts";
import { plainText } from "../cardText.ts";
import { howMany } from "../howMany.ts";
import useKeptDraft from "../useKeptDraft.ts";
import useOneAtATime from "../useOneAtATime.ts";
import Button from "./Button.tsx";
import styles from "./CardEditor.module.css";
import CardForm from "./CardForm.tsx";
import CardStylePicker from "./CardStylePicker.tsx";
import Dialog from "./Dialog.tsx";
import type { RichFieldHandle } from "./RichField.tsx";
import SaveStateBar from "./SaveStateBar.tsx";

type CardRecord = {
  id: number | string;
  question: string;
  answer: string;
  hint: string;
  difficulty: number;
  tags: string;
};
type CardEditorProps = {
  paper?: { value?: string; onChange: (style: string) => void };
  card?: CardRecord | null;
  onSave: (body: ReturnType<typeof normalize>) => Promise<boolean | string> | boolean | string;
  onClose: () => void;
};

/** Full edit of an existing card, in the same form as quick add (one way to write a card).
 *  Ctrl/⌘+S saves. Any close with unsaved changes asks inline — Keep editing has focus —
 *  instead of stacking a second dialog. `onSave(body)` resolves true or an error message. */
export default function CardEditor({ card = null, onSave, onClose, paper }: CardEditorProps) {
  const baseline = useMemo(() => (card ? draftFrom(card) : emptyDraft()), [card]);
  const [draft, setDraft, { forget }] = useKeptDraft(card?.id ?? "new", baseline);
  const [errors, setErrors] = useState<{
    question?: string;
    answer?: string;
    hint?: string;
    tags?: string;
  }>({});
  const [tried, setTried] = useState(false);
  const { busy: saving, run } = useOneAtATime();
  const [failure, setFailure] = useState("");
  const [confirming, setConfirming] = useState(false);
  const questionRef = useRef<RichFieldHandle | null>(null);
  const answerRef = useRef<RichFieldHandle | null>(null);
  const refs = { question: questionRef, answer: answerRef };
  const keep = useRef<HTMLButtonElement | null>(null);
  const returnTo = useRef<Element | null>(null);
  const dirty = isDirty(draft, baseline);
  const invalid = tried && Object.keys(errors).length > 0;
  const state = saving
    ? "saving"
    : failure
      ? "failed"
      : invalid
        ? "invalid"
        : dirty
          ? "dirty"
          : "clean";

  function change(patch: Partial<typeof draft>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    setFailure("");
    if (tried) setErrors(validate(next));
  }

  async function save() {
    if (saving || !dirty) return;
    const found = validate(draft);
    setTried(true);
    setErrors(found);
    if (found.question) return refs.question.current?.focus();
    if (found.answer) return refs.answer.current?.focus();
    if (Object.keys(found).length) return undefined;
    setFailure("");
    try {
      const result = await run(() => onSave(normalize(draft)));
      if (result === true) forget();
      else if (result !== undefined)
        setFailure(
          typeof result === "string" && result
            ? result
            : "Could not save. Your text is still here.",
        );
    } catch {
      setFailure("Could not save. Your text is still here.");
    }
    return undefined;
  }

  // The discard choice takes focus when it appears; Keep editing gives it back to the field.
  // Done at commit time (not in a later frame) so no keystroke lands outside the dialog.
  useEffect(() => {
    if (confirming) keep.current?.focus();
    else if (returnTo.current) {
      const target = returnTo.current.isConnected ? returnTo.current : questionRef.current;
      returnTo.current = null;
      (target as { focus?: () => void } | null)?.focus?.();
    }
  }, [confirming]);

  function requestClose() {
    if (saving) return;
    if (!dirty) onClose();
    else {
      returnTo.current = document.activeElement;
      setConfirming(true);
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    // saved by the form already, or meant for a window opened from it
    if (
      event.defaultPrevented ||
      (event.target as Element | null)?.closest("dialog") !== event.currentTarget
    )
      return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void save();
    }
  }

  const words = countWords(`${plainText(draft.question)} ${plainText(draft.answer)}`);
  return (
    <Dialog
      className={styles.cardDialog}
      title={card ? "Edit card" : "New card"}
      size="lg"
      onRequestClose={requestClose}
      onKeyDown={onKeyDown}
      footer={
        confirming ? (
          <fieldset className={styles.confirm}>
            <legend className="sr-only">Unsaved changes</legend>
            <p className={styles.confirmText} role="status">
              Discard unsaved changes?
            </p>
            <Button ref={keep} variant="strong" onClick={() => setConfirming(false)}>
              Keep editing
            </Button>
            <Button
              variant="quiet"
              onClick={() => {
                forget();
                onClose();
              }}
            >
              Discard
            </Button>
          </fieldset>
        ) : (
          <SaveStateBar
            state={state}
            message={failure || undefined}
            onSave={save}
            onCancel={requestClose}
            saveLabel={card ? "Save card" : "Create card"}
          />
        )
      }
    >
      <div className={styles.editor} data-paper={paper?.value}>
        <CardForm
          draft={draft}
          onChange={change}
          errors={errors}
          onSubmit={save}
          refs={refs}
          disabled={saving}
          defaultDetails
          layout="stack"
        />
        {paper && (
          <CardStylePicker
            value={paper.value ?? ""}
            onChange={paper.onChange}
            onReset={paper.value ? () => paper.onChange("") : undefined}
          />
        )}
        <p className={styles.count} aria-hidden="true">
          {howMany(words, "word")} ·{" "}
          {howMany(draft.question.length + draft.answer.length, "character")}
        </p>
      </div>
    </Dialog>
  );
}
