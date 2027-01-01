import type { ElementType, ReactNode } from "react";
import styles from "./PaperWindow.module.css";

type PaperWindowProps = {
  as?: ElementType;
  top?: ReactNode;
  status?: ReactNode;
  actions?: ReactNode;
  tone?: string;
  className?: string;
  children?: ReactNode;
  [key: string]: unknown;
};

/** Floating document window shell: optional top strip (title or tabs), paper body, and a
 *  monospaced status footer with actions. */
export default function PaperWindow({
  as: Tag = "section",
  top = null,
  status = null,
  actions = null,
  tone = "paper",
  className = "",
  children,
  ...rest
}: PaperWindowProps) {
  return (
    <Tag className={`${styles.window} ${className}`.trim()} data-tone={tone} {...rest}>
      {top && <div className={styles.top}>{top}</div>}
      <div className={styles.body}>{children}</div>
      {(status || actions) && (
        <div className={styles.foot}>
          <div className={styles.status}>{status}</div>
          {actions && <div className={styles.actions}>{actions}</div>}
        </div>
      )}
    </Tag>
  );
}
