import type { Reports } from "../reports.ts";
import { PrivacyNoteLink } from "./PrivacyNote.tsx";
import styles from "./ShareBox.module.css";

type ShareBoxProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  reports: Reports;
};

/** "Share diagnostics" while an account is made: never ticked beforehand, and the account is made
 *  just the same without it. */
export default function ShareBox({ checked, onChange, reports }: ShareBoxProps) {
  return (
    <div className={styles.share}>
      <label>
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
        <span>Share diagnostics if something breaks (optional)</span>
      </label>
      <PrivacyNoteLink reports={reports} />
    </div>
  );
}
