import styles from "./ProgressBar.module.css";

type ProgressBarProps = {
  value: number;
  max: number;
  label: string;
  className?: string;
};

/** Determinate progress (e.g. cards done in a study session). */
export default function ProgressBar({ value, max, label, className = "" }: ProgressBarProps) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div
      className={`${styles.track} ${className}`.trim()}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value} of ${max}`}
    >
      <span className={styles.fill} style={{ transform: `translateX(${pct - 100}%)` }} />
    </div>
  );
}
