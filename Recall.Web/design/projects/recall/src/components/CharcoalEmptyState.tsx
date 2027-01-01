import styles from "./CharcoalEmptyState.module.css";

function Crest({ tone }: { tone: string }) {
  return (
    <svg
      className={styles.crest}
      data-tone={tone}
      viewBox="0 0 88 52"
      fill="none"
      aria-hidden="true"
    >
      <path d="M4 26H27" stroke="currentColor" strokeWidth="1" opacity="0.55" />
      <path d="M61 26H84" stroke="currentColor" strokeWidth="1" opacity="0.55" />
      <path d="M44 6L60 26L44 46L28 26Z" stroke="currentColor" strokeWidth="1.2" />
      <path d="M44 12L55 26L44 40L33 26Z" stroke="currentColor" strokeWidth="0.75" opacity="0.6" />
      {tone === "error" ? (
        <path
          d="M44 19V28M44 32.5V33.5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      ) : (
        <>
          <path
            d="M36 29C39 26.5 41.5 26.5 44 28C46.5 26.5 49 26.5 52 29V21.5C49 20 46.5 20.2 44 22C41.5 20.2 39 20 36 21.5Z"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <path d="M44 22V28" stroke="currentColor" strokeWidth="1" />
        </>
      )}
    </svg>
  );
}

type CharcoalEmptyStateProps = {
  title: React.ReactNode;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  level?: 1 | 2 | 3 | 4 | 5 | 6;
  tone?: "calm" | "error" | string;
  compact?: boolean;
};

/** Obsidian-and-brass framed empty state for Charcoal pages: keeps all text grounded on a
 *  frosted double-rule panel over the lit bookcloth instead of floating bare on the weave. */
export default function CharcoalEmptyState({
  title,
  children,
  actions = null,
  level = 2,
  tone = "calm",
  compact = false,
}: CharcoalEmptyStateProps) {
  const Heading = `h${level}` as const;
  return (
    <div
      className={styles.outer}
      data-tone={tone}
      data-compact={compact ? "true" : undefined}
      role={tone === "error" ? "alert" : undefined}
    >
      <div className={styles.inner}>
        {!compact && <Crest tone={tone} />}
        <Heading className={styles.title}>{title}</Heading>
        {children && <div className={styles.text}>{children}</div>}
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </div>
  );
}
