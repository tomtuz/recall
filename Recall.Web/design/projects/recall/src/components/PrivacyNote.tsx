import { useState } from "react";
import type { Reports } from "../reports.ts";
import Button from "./Button.tsx";
import Dialog from "./Dialog.tsx";
import styles from "./PrivacyNote.module.css";
import ReportProblem from "./ReportProblem.tsx";

// Checked line by line in the code: a new kind of data gets its line here.
const KEPT = [
  [
    "Cookies",
    "They keep you logged in for 7 days after your last visit and show your pictures.",
  ],
  ["This device", "Your settings, drafts, a copy of your courses, and ratings not sent yet."],
  [
    "Our server",
    "Your name, email, joining date, scrambled password, two-step login key, courses, cards, pictures and ratings, and the devices you logged in on. Administrators can read private courses and see your name and email.",
  ],
  [
    "Password links",
    "For 30 days: who made a link, for whom, when, and when it was used. Never the link itself.",
  ],
  [
    "When something breaks",
    "If this server passes faults on: what failed, when, on which page and in which version of Recall, your last kinds of actions, your browser and system, whether the window is small or dark, and a shortened network address.",
  ],
  [
    "If you report a problem",
    "Also your sentence, your phone’s model, window size, screen sharpness, touch, and whether you are online or use Recall as an app. You see it all before it is sent.",
  ],
  [
    "Only if you share diagnostics",
    "Also your device’s details, language and time zone, up to 30 seconds of taps and scrolling, where the parts of the page stood and how much text they held, and your account number.",
  ],
  [
    "Fault records",
    "Never your screen, what you study or type, except the sentence in a report.",
  ],
  ["Deleting your account", "Ask the administrator."],
  [
    "Every request",
    "If this server passes faults on: the result and the kind of each request, your browser and a shortened network address, never what you looked for.",
  ],
  [
    "Others",
    "No advertising, and no outside service watches you. A video in a card comes from YouTube or Vimeo.",
  ],
];

type PrivacyNoteProps = {
  /** questions go the way of a report */
  reports: Reports;
  onClose: () => void;
};

/** What Recall keeps and where to ask. */
export default function PrivacyNote({ reports, onClose }: PrivacyNoteProps) {
  const [asking, setAsking] = useState(false);
  if (asking) return <ReportProblem reports={reports} onClose={() => setAsking(false)} />;
  return (
    <Dialog title="What Recall keeps" size="sm" onRequestClose={onClose}>
      <dl className={styles.kept}>
        {KEPT.map(([what, words]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{words}</dd>
          </div>
        ))}
        <div>
          <dt>Questions</dt>
          <dd>
            Use{" "}
            <button type="button" onClick={() => setAsking(true)}>
              Report a problem
            </button>
            .
          </dd>
        </div>
      </dl>
    </Dialog>
  );
}

/** The quiet way to the note, wherever somebody gives Recall something of theirs. */
export function PrivacyNoteLink({ reports }: { reports: Reports }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        What Recall keeps
      </Button>
      {open && <PrivacyNote reports={reports} onClose={() => setOpen(false)} />}
    </>
  );
}
