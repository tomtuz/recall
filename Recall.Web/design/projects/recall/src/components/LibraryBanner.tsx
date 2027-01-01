import styles from "./LibraryBanner.module.css";
import OliveBranch from "./OliveBranch.tsx";

type LibraryBannerProps = {
  title?: string;
  note: React.ReactNode;
  action?: React.ReactNode;
};

/** The library's head: its name and what is in it at the left, a painted terrace at the right
 *  (by night a strip, by day running down behind the decks), and one action. */
export default function LibraryBanner({ title = "Library", note, action }: LibraryBannerProps) {
  return (
    <header className={styles.banner}>
      <div className={styles.painting} aria-hidden="true">
        <OliveBranch className={styles.branch} />
      </div>
      <div className={styles.text}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.note}>{note}</p>
      </div>
      {action && <div className={styles.action}>{action}</div>}
    </header>
  );
}
