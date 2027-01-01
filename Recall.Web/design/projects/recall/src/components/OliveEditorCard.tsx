import type { RefObject } from "react";
import useCardWriting from "../editor/useCardWriting.ts";
import useEditorWidth from "../editor/useEditorWidth.ts";
import CardTools from "./CardTools.tsx";
import OliveCottonCard from "./OliveCottonCard.tsx";
import styles from "./OliveEditorCard.module.css";
import RichField, { type RichFieldHandle } from "./RichField.tsx";

type OliveEditorCardProps = {
  heading: string;
  subtitle?: string;
  draft: { question: string; answer: string };
  errors?: Record<string, string>;
  saving?: boolean;
  questionRef?: RefObject<RichFieldHandle | null>;
  onChange: (patch: Partial<{ question: string; answer: string }>) => void;
  onSave: () => void;
  onSaveNext: () => void;
  onCancel?: () => void;
  onDelete?: () => void;
};

/** Laid-ivory cotton card editor: the question, the answer on recessed parchment, espresso Save.
 *  Both parts are Recall's own card fields, so tools, formulas and pictures work. With `onDelete`
 *  it edits an existing card. Enter goes from question to answer, Ctrl+Enter saves. */
export default function OliveEditorCard({
  heading,
  subtitle,
  draft,
  errors = {},
  saving = false,
  questionRef,
  onChange,
  onSave,
  onSaveNext,
  onCancel,
  onDelete,
}: OliveEditorCardProps) {
  const writing = useCardWriting({
    draft,
    errors,
    onChange,
    onSave: onSaveNext,
    refs: { question: questionRef },
  });
  const { host, style, grip } = useEditorWidth(760);
  return (
    <div ref={host} className={styles.host} style={style}>
      <div className={`${styles.edgeGrip} ${styles.edgeLeft}`} {...grip(-1)} />
      <div className={`${styles.edgeGrip} ${styles.edgeRight}`} {...grip(1)} />
      <OliveCottonCard className={styles.outer} innerClassName={styles.inner}>
        <header className={styles.head}>
          <div className={styles.headText}>
            <h1 className={styles.title}>{heading}</h1>
            {subtitle && <p className={styles.sub}>{subtitle}</p>}
          </div>
          <CardTools {...writing.tools} />
        </header>
        <form
          className={styles.form}
          aria-label="Card"
          onSubmit={(event) => {
            event.preventDefault();
            onSaveNext();
          }}
          onKeyDown={writing.onKeyDown}
        >
          <RichField {...writing.question} label="Question" className={styles.question} />
          <RichField {...writing.answer} label="Answer" className={styles.answer} />
          <footer className={styles.foot}>
            <span className={styles.hint}>Ctrl+Enter saves</span>
            <div className={styles.actions}>
              {onDelete ? (
                <>
                  <button
                    type="button"
                    className={styles.dangerBtn}
                    disabled={saving}
                    onClick={onDelete}
                  >
                    Delete
                  </button>
                  {onCancel && (
                    <button
                      type="button"
                      className={styles.quietBtn}
                      disabled={saving}
                      onClick={onCancel}
                    >
                      Cancel
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className={styles.quietBtn}
                  disabled={saving}
                  onClick={onSave}
                >
                  Done
                </button>
              )}
              <button type="submit" className={styles.espressoBtn} disabled={saving}>
                {saving ? "Saving…" : onDelete ? "Save card" : "Save and add next"}
              </button>
            </div>
          </footer>
        </form>
      </OliveCottonCard>
    </div>
  );
}
