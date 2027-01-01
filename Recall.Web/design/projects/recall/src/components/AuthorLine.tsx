import styles from "./AuthorLine.module.css";
import { IconShield } from "./Icons.tsx";

export type Author = { name: string; admin: boolean };

/** Who a course is by, as one more small fact: "by Anna", or "by admin" when the server says that
 *  its owner is an administrator: a name alone never gets the small gold shield. */
export default function AuthorLine({ author }: { author: Author }) {
  return (
    <span className={styles.by} data-admin={author.admin || undefined}>
      by {author.admin ? "admin" : author.name}
      {author.admin && <IconShield size="1em" className={styles.shield} />}
    </span>
  );
}
