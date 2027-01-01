import styles from "./Switch.module.css";

type SwitchProps = Omit<React.ComponentProps<"button">, "onChange"> & {
  label: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/** On/off toggle with its visible label inside the 44px button (role="switch"). */
export default function Switch({ label, checked, onChange, className = "", ...rest }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`${styles.switch} ${className}`.trim()}
      onClick={() => onChange(!checked)}
      {...rest}
    >
      <span className={styles.track} aria-hidden="true">
        <span className={styles.thumb} />
      </span>
      <span className={styles.label}>{label}</span>
    </button>
  );
}
