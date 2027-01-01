import { useMemo, useState } from "react";
import { LIMITS, parseBulk } from "../parseBulk.ts";
import useOneAtATime from "../useOneAtATime.ts";
import styles from "./BulkPaste.module.css";
import Button from "./Button.tsx";
import Chip from "./Chip.tsx";
import Field from "./Field.tsx";
import { IconPaste } from "./Icons.tsx";

type BulkPasteProps = {
  onAdd: (cards: ReturnType<typeof parseBulk>["cards"]) => Promise<boolean> | boolean;
  busy?: boolean;
};

const FORMAT_LABEL: Record<string, string> = {
  lines: "One card per line",
  blocks: "Blank-line blocks",
  json: "JSON array",
  document: "Recall cards document",
  empty: "Waiting for text",
};
const EXAMPLE =
  "What does REST stand for? :: Representational state transfer\nWhich verb is idempotent and safe? :: GET";

/** Paste many cards at once with a live preview. Accepts "question :: answer" lines
 *  (or Tab, |, —), blank-line separated blocks, the JSON import array or a Recall cards document.
 *  Problems name their line; valid cards can still be added. */
export default function BulkPaste({ onAdd, busy = false }: BulkPasteProps) {
  const [text, setText] = useState("");
  const { busy: adding, run } = useOneAtATime();
  const result = useMemo(() => parseBulk(text), [text]);
  const count = result.cards.length;
  const tooMany = count > LIMITS.batch;

  return (
    <div className={styles.bulk}>
      <Field
        as="textarea"
        label="Paste your cards"
        rows={6}
        value={text}
        onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => setText(event.target.value)}
        placeholder={EXAMPLE}
        controlClassName={styles.source}
        spellCheck="false"
        hint={
          <span className={styles.help}>
            One card per line as <code>question :: answer</code> (Tab, <code>|</code> or{" "}
            <code>—</code> work too), blocks separated by a blank line, or a JSON array.
          </span>
        }
      />

      {text.trim() && (
        <section className={styles.preview} aria-label="Preview">
          <div className={styles.previewHead}>
            <Chip tone="outline" mono>
              {FORMAT_LABEL[result.format]}
            </Chip>
            <span className={styles.counts} aria-live="polite">
              <strong>{count}</strong> {count === 1 ? "card" : "cards"} ready
              {result.problems.length > 0 && <> · {result.problems.length} skipped</>}
            </span>
          </div>
          {count > 0 && (
            <ol className={styles.list}>
              {result.cards.slice(0, 6).map((card) => (
                <li key={`${card.line}-${card.question}`} className={styles.item}>
                  <span className={styles.q}>{card.question}</span>
                  <span className={styles.a}>{card.answer}</span>
                </li>
              ))}
              {count > 6 && <li className={styles.more}>and {count - 6} more</li>}
            </ol>
          )}
          {result.problems.length > 0 && (
            <ul className={styles.problems}>
              {result.problems.slice(0, 4).map((p) => (
                <li key={`${p.line ?? "document"}:${p.text}`}>
                  {p.line ? `Line ${p.line}: ` : ""}
                  {p.text}
                </li>
              ))}
              {result.problems.length > 4 && <li>…and {result.problems.length - 4} more</li>}
            </ul>
          )}
          {tooMany && (
            <p className={styles.problems} role="alert">
              One import takes at most {LIMITS.batch} cards.
            </p>
          )}
        </section>
      )}

      <div className={styles.actions}>
        <Button
          variant="strong"
          icon={<IconPaste />}
          disabled={!count || tooMany}
          busy={busy || adding}
          onClick={async () => {
            if (await run(() => onAdd(result.cards))) setText("");
          }}
        >
          {count ? `Add ${count} ${count === 1 ? "card" : "cards"}` : "Add cards"}
        </Button>
      </div>
    </div>
  );
}
