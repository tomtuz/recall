import type { ReactNode } from "react";
import Button from "./Button.tsx";
import Kbd from "./Kbd.tsx";
import styles from "./SaveStateBar.module.css";

const TEXT: Record<string, string> = {
  clean: "No changes",
  new: "New card",
  dirty: "Unsaved changes",
  invalid: "Fix the marked fields",
  saving: "Saving…",
  saved: "Saved",
  failed: "Not saved",
};

type SaveStateBarProps = {
  state: string;
  message?: ReactNode;
  onSave: () => void;
  onCancel?: () => void;
  saveLabel?: string;
  shortcut?: boolean;
};

/** Save status + actions for a form. It only reports the state its owner passes in; it
 *  never decides that saving worked. Save is disabled while clean or saving (re-entry). */
export default function SaveStateBar({
  state,
  message = undefined,
  onSave,
  onCancel,
  saveLabel = "Save",
  shortcut = true,
}: SaveStateBarProps) {
  const blocked = state === "clean" || state === "saving" || state === "saved";
  return (
    <div className={styles.bar} data-state={state}>
      <p className={styles.status} role="status" aria-live="polite">
        <span className={styles.dot} aria-hidden="true" />
        {message ?? TEXT[state]}
      </p>
      <div className={styles.actions}>
        {shortcut && (
          <span className={styles.shortcut} aria-hidden="true">
            <Kbd>Ctrl</Kbd>+<Kbd>S</Kbd>
          </span>
        )}
        <span className={styles.buttons}>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel} disabled={state === "saving"}>
              Cancel
            </Button>
          )}
          <Button
            variant="strong"
            onClick={onSave}
            disabled={blocked}
            busy={state === "saving"}
            aria-keyshortcuts={shortcut ? "Control+S" : undefined}
          >
            {state === "saving" ? "Saving…" : saveLabel}
          </Button>
        </span>
      </div>
    </div>
  );
}
