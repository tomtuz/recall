import sprig from "../assets/books/branch-side-480.webp";
import styles from "./EmptyState.module.css";

type EmptyStateProps = {
  title: React.ReactNode;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  level?: 1 | 2 | 3 | 4 | 5 | 6;
  tone?: "calm" | "error" | string;
  compact?: boolean;
};

/** Says why a place is empty and offers the next step, under a painted
 *  olive sprig (`compact`: words only). Heading level follows the page.
 *  tone: calm (nothing yet / all done) · error (load failed: explain + retry). */
export default function EmptyState({
  title,
  children,
  actions = null,
  level = 2,
  tone = "calm",
  compact = false,
}: EmptyStateProps) {
  const Heading = `h${level}` as const;
  return (
    <div
      className={styles.empty}
      data-tone={tone}
      data-compact={compact ? "true" : undefined}
      role={tone === "error" ? "alert" : undefined}
    >
      {!compact && <img className={styles.sprig} src={sprig} alt="" draggable="false" />}
      <Heading className={styles.title}>{title}</Heading>
      {children && <div className={styles.text}>{children}</div>}
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}
