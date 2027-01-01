import Button from "./Button.tsx";
import Chip from "./Chip.tsx";
import styles from "./SessionsTable.module.css";

type SessionRow = {
  id: string;
  device: string;
  started: string;
  expires: string;
  active: boolean;
  current?: boolean;
};

type SessionsTableProps = {
  sessions: SessionRow[];
  ending?: string[];
  onSignOut: (id: string) => void;
};

/** Signed-in sessions as a real table; where its own box is too narrow for the columns, each row
 *  stacks (device; signed in; expires; state and Sign out) and the cells show their column names,
 *  which the headers already give screen readers. It never scrolls sideways. Row actions name
 *  their session; the current device signs out from the account menu. `ending`: the ids being
 *  signed out now. */
export default function SessionsTable({ sessions, ending = [], onSignOut }: SessionsTableProps) {
  return (
    <div className={styles.frame}>
      <table className={styles.table}>
        <caption className={styles.srOnly}>Signed-in sessions</caption>
        <thead>
          <tr>
            <th scope="col">Device</th>
            <th scope="col">Signed in</th>
            <th scope="col">Expires</th>
            <th scope="col">State</th>
            <th scope="col">
              <span className={styles.srOnly}>Action</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((s) => (
            <tr key={s.id}>
              <td className={styles.deviceCell}>
                <span className={styles.device}>{s.device}</span>{" "}
                <code className={styles.id}>{s.id.slice(0, 8)}</code>
                {s.current && <Chip tone="info">This device</Chip>}
              </td>
              <td className={styles.when}>
                <span className={styles.label} aria-hidden="true">
                  Signed in{" "}
                </span>
                {s.started}
              </td>
              <td className={styles.when}>
                <span className={styles.label} aria-hidden="true">
                  Expires{" "}
                </span>
                {s.expires}
              </td>
              <td>
                <Chip tone={s.active ? "leaf" : "outline"}>{s.active ? "Active" : "Ended"}</Chip>
              </td>
              <td className={styles.action}>
                {s.active && !s.current && (
                  <Button
                    variant="quiet"
                    size="sm"
                    busy={ending.includes(s.id)}
                    onClick={() => onSignOut(s.id)}
                    aria-label={`Sign out ${s.device}`}
                  >
                    Sign out
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
