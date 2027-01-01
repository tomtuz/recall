import styles from "./FigureRow.module.css";

type FigureRowProps = { figures: { value: string | number; label: string }[] };

/** A few large numbers in one line, each with a small word under it. */
export default function FigureRow({ figures }: FigureRowProps) {
  return (
    <dl className={styles.figures}>
      {figures.map(({ value, label }) => (
        <div key={label} className={styles.figure}>
          <dt>{label}</dt>
          <dd>{typeof value === "number" ? value.toLocaleString("en") : value}</dd>
        </div>
      ))}
    </dl>
  );
}
