import { useId, useState } from "react";
import useCardWriting from "../editor/useCardWriting.ts";
import { LIMITS } from "../parseBulk.ts";
import { splitTags } from "../tags.ts";
import styles from "./CardForm.module.css";
import CardTools from "./CardTools.tsx";
import DifficultyStars, { DIFFICULTY_NAMES } from "./DifficultyStars.tsx";
import Field from "./Field.tsx";
import { IconChevronDown } from "./Icons.tsx";
import RichField, { type RichFieldHandle } from "./RichField.tsx";
import TagInput from "./TagInput.tsx";

type CardFormDraft = {
  question: string;
  answer: string;
  hint: string;
  tags: string;
  difficulty: number;
};
type CardFormErrors = {
  question?: string;
  answer?: string;
  hint?: string;
  tags?: string;
};
type CardFormProps = {
  draft: CardFormDraft;
  onChange: (patch: Partial<CardFormDraft>) => void;
  errors?: CardFormErrors;
  onSubmit: () => void;
  disabled?: boolean;
  refs?: {
    question?: React.RefObject<RichFieldHandle | null>;
    answer?: React.RefObject<RichFieldHandle | null>;
  };
  defaultDetails?: boolean;
  layout?: "split" | "stack" | string;
  enterSaves?: boolean;
};

/** The one card form used everywhere (quick add and full edit).
 *  Writing flow: Question → Enter → Answer, Ctrl/⌘+Enter submits from any field; with
 *  `enterSaves` (quick add) Enter in the answer submits too and Shift+Enter is a new line. Question and answer are rich (formatting, images,
 *  formulas, code; stored as Markdown). Hint, tags and difficulty sit behind "Details",
 *  summarised on the toggle so nothing is hidden silently. The card's own tools (preview, copy,
 *  spelling, shortcuts) stand in the corner. Fully controlled. */
export default function CardForm({
  draft,
  onChange,
  errors = {},
  onSubmit,
  disabled = false,
  refs = {},
  defaultDetails = false,
  layout = "split",
  enterSaves = false,
}: CardFormProps) {
  const [details, setDetails] = useState(defaultDetails || !!errors.hint || !!errors.tags);
  const writing = useCardWriting({
    draft,
    errors,
    onChange,
    onSave: onSubmit,
    refs,
    enterSaves,
    disabled,
  });
  const detailsId = useId();
  const set = (field: "hint") => (event: React.ChangeEvent<HTMLTextAreaElement>) =>
    onChange({ [field]: event.target.value });
  const open = details || !!errors.hint || !!errors.tags;

  const tagCount = splitTags(draft.tags).length;
  const summary = [
    draft.hint.trim() ? "hint" : null,
    tagCount ? `${tagCount} ${tagCount === 1 ? "tag" : "tags"}` : null,
    DIFFICULTY_NAMES[draft.difficulty - 1],
  ].filter(Boolean);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: This wrapper delegates keyboard shortcuts to its already-labelled child editors.
    <div className={styles.form} onKeyDown={writing.onKeyDown} data-layout={layout}>
      <div className={styles.stage}>
        <div className={styles.pair}>
          <RichField {...writing.question} required placeholder="What does REST stand for?" />
          <RichField {...writing.answer} required placeholder="Representational state transfer" />
        </div>
        {/* after the fields in tab order, drawn in the corner of the labels' line */}
        <CardTools className={styles.tools} {...writing.tools} />
      </div>

      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setDetails((v) => !v)}
      >
        <IconChevronDown size={18} className={styles.chevron} />
        <span>Details</span>
        <span className={styles.summary}>{summary.join(" · ")}</span>
      </button>

      <div id={detailsId} className={styles.details} hidden={!open}>
        <Field
          as="textarea"
          label="Hint"
          rows={1}
          optional
          value={draft.hint}
          max={LIMITS.hint}
          error={errors.hint}
          disabled={disabled}
          hint="Shown on the card before the answer."
          onChange={set("hint")}
        />
        <div className={styles.row}>
          <TagInput
            value={draft.tags}
            onChange={(tags: string) => onChange({ tags })}
            max={LIMITS.tags}
          />
          <div className={styles.difficulty}>
            {/* The radio group carries the same name; this is the visual label only. */}
            <span className={styles.label} aria-hidden="true">
              Difficulty
            </span>
            <DifficultyStars
              value={draft.difficulty}
              onChange={(difficulty: number) => onChange({ difficulty })}
              caption
              size="lg"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
