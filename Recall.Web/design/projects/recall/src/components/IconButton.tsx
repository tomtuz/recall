import styles from "./IconButton.module.css";

type IconButtonProps = React.ComponentProps<"button"> & {
  label: string;
  icon: React.ReactNode;
  variant?: "ghost" | "quiet" | "danger";
  size?: "sm" | "md";
  pressed?: boolean;
};

/** Square icon-only control. `label` is required: it is the accessible name and tooltip. */
export default function IconButton({
  label,
  icon,
  variant = "ghost",
  size = "md",
  pressed,
  className = "",
  ...rest
}: IconButtonProps) {
  return (
    <button
      type="button"
      className={`${styles.button} ${className}`.trim()}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      data-variant={variant}
      data-size={size}
      {...rest}
    >
      {icon}
    </button>
  );
}
