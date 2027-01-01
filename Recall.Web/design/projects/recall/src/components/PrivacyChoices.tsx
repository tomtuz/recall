import { useId, useState } from "react";
import type { Reports } from "../reports.ts";
import Button from "./Button.tsx";
import styles from "./PrivacyChoices.module.css";
import { PrivacyNoteLink } from "./PrivacyNote.tsx";
import ReportProblem from "./ReportProblem.tsx";
import Switch from "./Switch.tsx";

type PrivacyChoicesProps = {
  reports: Reports;
  /** as chosen when the account was made; off for everybody who had one before; null: no account, no choice */
  sharing?: boolean | null;
};

/** Settings' part about privacy: "Share diagnostics" as chosen before, what Recall
 *  keeps, and a report by hand, which needs no switch. */
export default function PrivacyChoices({ reports, sharing = false }: PrivacyChoicesProps) {
  const [on, setOn] = useState(sharing === true);
  const [open, setOpen] = useState(false);
  const about = useId();
  const turn = (next: boolean) => {
    setOn(next);
    if (next) reports.enable().catch(() => setOn(false));
    else reports.disable();
  };
  return (
    <section className={styles.choices} aria-label="Privacy">
      {sharing !== null && (
        <>
          <Switch label="Share diagnostics" checked={on} onChange={turn} aria-describedby={about} />
          <p id={about}>
            If something breaks, Recall also sends device details and your last 30 seconds of taps
            and scrolling.
          </p>
        </>
      )}
      <div className={styles.links}>
        <PrivacyNoteLink reports={reports} />
        <Button variant="ghost" size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          Report a problem
        </Button>
      </div>
      {open && <ReportProblem reports={reports} onClose={() => setOpen(false)} />}
    </section>
  );
}
