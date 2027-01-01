import styles from "./AdminChange.module.css";
import { IconShield } from "./Icons.tsx";

const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const long = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** One quiet line for a course's owner: an administrator changed the course, and when that last
 *  was. It stays, with the newest date. The year is said when it is not this one. */
export default function AdminChange({ at }: { at: number }) {
  const day = new Date(at);
  const thisYear = day.getFullYear() === new Date().getFullYear();
  return (
    <p className={styles.line}>
      Changed by an{" "}
      <span className={styles.whole}>
        administrator <IconShield size="1em" className={styles.shield} />
      </span>{" "}
      <time className={styles.whole} dateTime={day.toISOString()} title={long.format(day)}>
        {(thisYear ? short : long).format(day)}
      </time>
    </p>
  );
}
