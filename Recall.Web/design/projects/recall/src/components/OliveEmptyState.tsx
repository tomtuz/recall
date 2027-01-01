import type { ReactNode } from "react";
import oliveSprig from "../assets/themes/ornament-olive-sprig.webp";
import OliveCottonCard from "./OliveCottonCard.tsx";
import styles from "./OliveEmptyState.module.css";

type OliveEmptyStateProps = {
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  level?: 1 | 2 | 3 | 4 | 5 | 6;
  tone?: string;
  framed?: boolean;
  className?: string;
};

/** Bespoke empty state for the Olive theme: laid-ivory cotton card with metallic gold leaf
 *  frame (or bare when nested inside another OliveCottonCard), copperplate olive-sprig
 *  engraving, serif heading, calm copy, and optional action controls. */
export default function OliveEmptyState({
  title,
  children,
  actions = null,
  level = 2,
  tone = "calm",
  framed = true,
  className = "",
}: OliveEmptyStateProps) {
  const Heading = `h${level}` as const;
  const body = (
    <section
      className={`${styles.empty} ${framed ? "" : styles.bare}`.trim()}
      data-tone={tone}
      role={tone === "error" ? "alert" : undefined}
    >
      <img className={styles.sprig} src={oliveSprig} alt="" decoding="async" aria-hidden="true" />

      <Heading className={styles.title}>{title}</Heading>
      {children && <div className={styles.text}>{children}</div>}
      {actions && <div className={styles.actions}>{actions}</div>}
    </section>
  );

  if (!framed) return body;

  return (
    <OliveCottonCard
      className={`${styles.outer} ${className}`.trim()}
      innerClassName={styles.inner}
    >
      {body}
    </OliveCottonCard>
  );
}
