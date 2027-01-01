import { useRef, useState } from "react";
import { emptyDraft, keepWritten, normalize, validate } from "../cardDraft.ts";
import type { Card } from "../cardProtocol.ts";
import { howMany } from "../howMany.ts";
import useKeptDraft from "../useKeptDraft.ts";
import useOneAtATime from "../useOneAtATime.ts";
import { writingElsewhere } from "../writingElsewhere.ts";
import BulkPaste from "./BulkPaste.tsx";
import Button from "./Button.tsx";
import styles from "./CardComposer.module.css";
import CardForm from "./CardForm.tsx";
import { IconPlus } from "./Icons.tsx";
import Kbd from "./Kbd.tsx";
import PaperWindow from "./PaperWindow.tsx";
import type { RichFieldHandle } from "./RichField.tsx";
import Tabs from "./Tabs.tsx";

type CardComposerProps = {
  onAdd: (
    cards: (Partial<Card> & Pick<Card, "question" | "answer">)[],
  ) => Promise<boolean> | boolean;
  cardCount?: number;
  name?: string;
};

/** Always-open card composer at the top of a topic: write, press Enter twice, next card.
 *  After each add the question field is focused again and tags/difficulty carry over,
 *  so a batch on one theme needs no repeated choices. "Paste many" handles lists.
 *  `name` keeps its half-written card apart from others (useKeptDraft). `onAdd(cards)` returns
 *  true when the cards were stored. */
export default function CardComposer({ onAdd, cardCount = 0, name = "quick" }: CardComposerProps) {
  const [mode, setMode] = useState("one");
  const [start] = useState(() => emptyDraft());
  const [draft, setDraft, { forget }] = useKeptDraft(name, start);
  const [errors, setErrors] = useState<{ question?: string; answer?: string }>({});
  const tried = useRef(false);
  const { busy, run } = useOneAtATime();
  const [announce, setAnnounce] = useState("");
  const refs = {
    question: useRef<RichFieldHandle | null>(null),
    answer: useRef<RichFieldHandle | null>(null),
  };

  function change(patch: Partial<typeof draft>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (tried.current) setErrors(validate(next));
  }

  async function submit() {
    const found = validate(draft);
    tried.current = true;
    setErrors(found);
    if (found.question) return refs.question.current?.focus();
    if (found.answer) return refs.answer.current?.focus();
    if (Object.keys(found).length) return undefined;
    const from = document.activeElement;
    if (!(await run(() => onAdd([normalize(draft)])))) return undefined;
    forget();
    setDraft((now) => keepWritten(now, draft, emptyDraft(draft)));
    tried.current = false;
    setAnnounce(`Card added. ${howMany(cardCount + 1, "card")} in this topic.`);
    if (!writingElsewhere(from)) refs.question.current?.focus();
    return undefined;
  }

  const status =
    mode === "one" ? (
      <>
        <span className={styles.keys}>
          <Kbd>Enter</Kbd> next field
        </span>
        <span className={styles.keys}>
          <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> new line
        </span>
        <span className={styles.keys}>
          <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> add
        </span>
      </>
    ) : (
      <span>Preview updates as you paste</span>
    );

  return (
    <PaperWindow
      className={styles.composer}
      aria-label="Add cards"
      status={status}
      actions={
        mode === "one" ? (
          <Button variant="strong" icon={<IconPlus />} busy={busy} onClick={submit}>
            Add card
          </Button>
        ) : null
      }
    >
      <Tabs
        label="How to add cards"
        variant="window"
        value={mode}
        onChange={setMode}
        items={[
          { id: "one", label: "Write a card" },
          { id: "many", label: "Paste many" },
        ]}
      >
        {mode === "one" ? (
          <CardForm
            enterSaves
            draft={draft}
            onChange={change}
            errors={errors}
            onSubmit={submit}
            refs={refs}
          />
        ) : (
          <BulkPaste
            onAdd={(cards) =>
              onAdd(cards.map(({ line: _line, ...card }) => ({ ...card, difficulty: 3, tags: "" })))
            }
          />
        )}
      </Tabs>
      <p className={styles.live} role="status" aria-live="polite">
        {announce}
      </p>
    </PaperWindow>
  );
}
