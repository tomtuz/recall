import { useLayoutEffect, useRef, useState } from "react";
import IconButton from "./IconButton.tsx";
import { IconCheck, IconCopy, IconEye, IconEyeOff } from "./Icons.tsx";
import styles from "./SecretField.module.css";

// bullets where the value is hidden (an ellipsis would read as a cut-off value); a fixed four hide the length
export const mask = (value: string) =>
  value.length > 24
    ? `${value.slice(0, 6)}${"•".repeat(4)}${value.slice(-6)}`
    : "•".repeat(value.length);

type SecretFieldProps = {
  label: string;
  value: string;
  revealable?: boolean;
  copyable?: boolean;
};

/** A secret or token, masked until revealed, with copy. Long values scroll inside their box. */
export default function SecretField({
  label,
  value,
  revealable = true,
  copyable = true,
}: SecretFieldProps) {
  const [shown, setShown] = useState(false);
  const [feedback, setFeedback] = useState<"idle" | "copied" | "failed">("idle");
  const attempt = useRef(0);
  const timer = useRef<number>(0);
  // A new value starts masked. Invalidate pending clipboard work before the next paint.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the value or its permissions change.
  useLayoutEffect(() => {
    setShown(false);
    setFeedback("idle");
    return () => {
      attempt.current++;
      clearTimeout(timer.current);
    };
  }, [value, revealable, copyable]);
  async function copy() {
    const current = ++attempt.current;
    clearTimeout(timer.current);
    setFeedback("idle");
    try {
      await navigator.clipboard.writeText(value);
      if (current !== attempt.current) return;
      setFeedback("copied");
      timer.current = window.setTimeout(() => setFeedback("idle"), 1600);
    } catch {
      if (current === attempt.current) setFeedback("failed");
    }
  }
  const fieldName = `${label}${shown ? "" : ", hidden"}`;
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <div className={styles.box}>
        {/* biome-ignore lint/a11y/useSemanticElements: Preserve native inline-code semantics for the displayed secret value. */}
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Long secret values remain keyboard-focusable for horizontal scrolling and selection. */}
        <code tabIndex={0} role="region" aria-label={fieldName} className={styles.value}>
          {shown ? value : mask(value)}
        </code>
        {revealable && (
          <IconButton
            size="sm"
            label={shown ? `Hide ${label}` : `Reveal ${label}`}
            pressed={shown}
            icon={shown ? <IconEyeOff /> : <IconEye />}
            onClick={() => setShown((v) => !v)}
          />
        )}
        {copyable && (
          <IconButton
            size="sm"
            label={`Copy ${label}`}
            icon={feedback === "copied" ? <IconCheck /> : <IconCopy />}
            onClick={copy}
          />
        )}
      </div>
      {copyable && (
        <span role="status" className={feedback === "failed" ? styles.error : styles.srOnly}>
          {feedback === "failed"
            ? "Could not copy. Try again."
            : feedback === "copied"
              ? "Copied"
              : ""}
        </span>
      )}
    </div>
  );
}
