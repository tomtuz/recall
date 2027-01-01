import type { ReactNode } from "react";
import styles from "./OliveCottonCard.module.css";

type OliveCottonCardProps = {
  stacked?: boolean;
  interactive?: boolean;
  className?: string;
  innerClassName?: string;
  children?: ReactNode;
};

/** Heavyweight 3mm laid-ivory cotton paper board for the Olive theme (color-scheme: light):
 *  surface-ivory-paper grain, beveled metallic-rimmed card-stock edge, multi-stop gold leaf
 *  frame, and optional stacked offset cards beneath. Static by default; pass interactive for
 *  clickable card tiles. */
export default function OliveCottonCard({
  stacked = false,
  interactive = false,
  className = "",
  innerClassName = "",
  children,
}: OliveCottonCardProps) {
  const classes = [
    styles.card,
    stacked ? styles.stacked : "",
    interactive ? styles.interactive : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <article className={classes}>
      <div className={`${styles.frame} ${innerClassName}`.trim()}>{children}</div>
    </article>
  );
}
