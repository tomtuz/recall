import styles from "./Chip.module.css";

type ChipProps = React.ComponentProps<"span"> & {
  tone?: "neutral" | "leaf" | "honey" | "warning" | "danger" | "info" | "outline";
  icon?: React.ReactNode;
  mono?: boolean;
  href?: string;
};

/** Small label; with `href` a link. tone: neutral · leaf · honey · warning · danger · info · outline.
 *  Colour is never the only signal: the text always says what the state is. */
export default function Chip({
  tone = "neutral",
  icon = null,
  mono = false,
  href = undefined,
  className = "",
  children,
  ...rest
}: ChipProps) {
  const Tag = (href ? "a" : "span") as "span";
  return (
    <Tag
      className={`${styles.chip} ${className}`.trim()}
      data-tone={tone}
      data-mono={mono ? "true" : undefined}
      {...(href && { href })}
      {...rest}
    >
      {icon && <span className={styles.icon}>{icon}</span>}
      {children}
    </Tag>
  );
}
