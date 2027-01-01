import styles from "./CardFrame.module.css";

type CardFrameProps = {
  style?: "framed" | "plain" | "engraved" | "linen" | "tiles" | "olive" | string;
  small?: boolean;
};

/** The printed edge of a card, laid inside its paper. style: framed (one fine line) · plain
 *  (nothing) · engraved (double line, turned corners) · linen (woven paper) · tiles (a meander).
 *  `small` draws it for a thumbnail. */
export default function CardFrame({ style = "framed", small = false }: CardFrameProps) {
  return (
    <span
      className={styles.frame}
      data-style={style}
      data-small={small || undefined}
      aria-hidden="true"
    >
      {style === "engraved" &&
        ["tl", "tr", "br", "bl"].map((corner) => (
          <svg
            key={corner}
            viewBox="0 0 48 48"
            className={styles.corner}
            data-at={corner}
            aria-hidden="true"
          >
            <path d="M8 24c7 0 9-3 9-8M24 8c0 7-3 9-8 9M17 17c5 1 8 4 9 9-5-1-8-4-9-9Z" />
            <circle cx="12" cy="12" r="2.2" />
          </svg>
        ))}
    </span>
  );
}
