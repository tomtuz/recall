import styles from "./Kbd.module.css";

/** A keyboard key hint. Hidden on touch-first layouts by the caller, never the only cue. */
export default function Kbd({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <kbd className={`${styles.kbd} ${className}`.trim()}>
      <span aria-hidden="true">{children}</span>
    </kbd>
  );
}
