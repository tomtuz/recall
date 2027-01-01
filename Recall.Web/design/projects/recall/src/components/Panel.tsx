import { useId } from "react";
import styles from "./Panel.module.css";

type PanelProps = {
  title: React.ReactNode;
  note?: React.ReactNode;
  action?: React.ReactNode;
  tone?: "paper" | "sand" | "admin";
  children: React.ReactNode;
};

/** A titled section on account pages: heading, optional note and a top-right action. */
export default function Panel({
  title,
  note,
  action = null,
  tone = "paper",
  children,
}: PanelProps) {
  const id = useId();
  return (
    <section className={styles.panel} data-tone={tone} aria-labelledby={id}>
      <header className={styles.head}>
        <div className={styles.titles}>
          <h2 id={id} className={styles.title}>
            {title}
          </h2>
          {note && <p className={styles.note}>{note}</p>}
        </div>
        {action}
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  );
}
