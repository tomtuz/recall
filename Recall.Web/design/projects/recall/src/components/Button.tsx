import styles from "./Button.module.css";

type ButtonElement = HTMLButtonElement | HTMLAnchorElement;
type ButtonProps = React.ButtonHTMLAttributes<ButtonElement> &
  React.AnchorHTMLAttributes<ButtonElement> & {
    ref?: React.Ref<ButtonElement>;
    variant?: "strong" | "leaf" | "honey" | "quiet" | "ghost" | "danger";
    size?: "sm" | "md" | "lg";
    icon?: React.ReactNode;
    iconEnd?: React.ReactNode;
    busy?: boolean;
    block?: boolean;
  };

/** One button for the whole app. `href` renders a link with the same look.
 *  variant: strong (one per view) · leaf · honey · quiet · ghost · danger.
 *  `busy` keeps the variant's look and the label, disables re-entry and announces via
 *  aria-busy; a spinner takes the icon's place (or leads the label when there is none). */
export default function Button({
  ref,
  variant = "leaf",
  size = "md",
  icon = null,
  iconEnd = null,
  href,
  busy = false,
  block = false,
  className = "",
  children,
  type = "button",
  disabled,
  ...rest
}: ButtonProps) {
  const cls = `${styles.button} ${className}`.trim();
  const data = {
    "data-variant": variant,
    "data-size": size,
    "data-block": block ? "true" : undefined,
  };
  const spinner = busy && !href && <span className={styles.spinner} aria-hidden="true" />;
  const body = (
    <>
      {(spinner || icon) && <span className={styles.icon}>{spinner || icon}</span>}
      {children != null && <span className={styles.label}>{children}</span>}
      {iconEnd && <span className={styles.icon}>{iconEnd}</span>}
    </>
  );
  if (href) {
    return (
      <a
        ref={ref as React.Ref<HTMLAnchorElement>}
        className={cls}
        href={href}
        {...data}
        {...(rest as React.AnchorHTMLAttributes<HTMLAnchorElement>)}
      >
        {body}
      </a>
    );
  }
  return (
    <button
      ref={ref as React.Ref<HTMLButtonElement>}
      className={cls}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy ? "true" : undefined}
      {...data}
      {...(rest as React.ButtonHTMLAttributes<HTMLButtonElement>)}
    >
      {body}
    </button>
  );
}
