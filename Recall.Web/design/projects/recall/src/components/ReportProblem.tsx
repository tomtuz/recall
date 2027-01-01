import { useRef, useState } from "react";
import { factsOf, type Preview, type Reports, SENTENCE_MOST } from "../reports.ts";
import Button from "./Button.tsx";
import Dialog from "./Dialog.tsx";
import Field from "./Field.tsx";
import styles from "./ReportProblem.module.css";

type ReportProblemProps = {
  reports: Reports;
  /** a page broke while "Share diagnostics" is off: the moment to offer it */
  offer?: boolean;
  onClose: () => void;
};

/** A report by hand, in two taps: the first shows what would be sent, the second
 *  sends it. Closed or taken back, that text is gone. */
export default function ReportProblem({ reports, offer = false, onClose }: ReportProblemProps) {
  const [sentence, setSentence] = useState("");
  const [seen, setSeen] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [trouble, setTrouble] = useState("");
  const running = useRef(false);
  const attempt = async (work: () => Promise<unknown>, failed: string) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setTrouble("");
    await work().catch(() => setTrouble(failed));
    running.current = false;
    setBusy(false);
  };
  const show = () =>
    attempt(async () => {
      const preview = await reports.preview(sentence.trim());
      if (!preview) throw new Error("nothing to send");
      setSeen(preview);
    }, "The report could not be made. Try again.");
  const share = () => attempt(reports.enable, "Sent. Share diagnostics could not be switched on.");
  const send = async (always: boolean) => {
    let done = false;
    await attempt(async () => {
      await seen?.send();
      done = true;
      setSeen(null);
      setSent(true);
    }, "The report could not be sent. Try again later.");
    // only now: turning it on throws the shown report away
    if (done && always) await share();
  };
  const facts = seen ? factsOf(seen.body) : [];
  const footer = sent ? (
    <Button variant="strong" onClick={onClose}>
      Close
    </Button>
  ) : seen ? (
    <>
      <Button variant="quiet" disabled={busy} onClick={() => setSeen(null)}>
        Back
      </Button>
      {offer && (
        <Button variant="quiet" disabled={busy} onClick={() => send(true)}>
          Always send these
        </Button>
      )}
      <Button variant="strong" busy={busy} onClick={() => send(false)}>
        {offer ? "Send this once" : "Send report"}
      </Button>
    </>
  ) : (
    <Button variant="strong" busy={busy} disabled={sentence.length > SENTENCE_MOST} onClick={show}>
      See what is sent
    </Button>
  );
  return (
    <Dialog
      title={sent ? "Report sent" : seen ? "This is sent" : "Report a problem"}
      size="sm"
      onRequestClose={onClose}
      footer={footer}
    >
      <div className={styles.report}>
        {sent ? (
          <p role="status">Thank you. It helps us find what went wrong.</p>
        ) : seen ? (
          <>
            {facts.length > 0 && (
              <dl>
                {facts.map(([what, words]) => (
                  <div key={what}>
                    <dt>{what}</dt>
                    <dd>{words}</dd>
                  </div>
                ))}
              </dl>
            )}
            {offer && (
              <p>
                “Always send these” switches on Share diagnostics: with the next fault Recall also
                sends your device’s details and last 30 seconds of taps and scrolling. Settings
                switches it off.
              </p>
            )}
            <details open={facts.length === 0}>
              <summary>Show exactly</summary>
              {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a long report scrolls by keyboard. */}
              <pre tabIndex={0}>{seen.body}</pre>
            </details>
          </>
        ) : (
          <Field
            as="textarea"
            rows={3}
            label="What happened?"
            optional
            max={SENTENCE_MOST}
            hint="One sentence. Please leave out names and other personal things."
            value={sentence}
            onChange={(event) => setSentence(event.currentTarget.value)}
            data-autofocus
          />
        )}
        {trouble && <p role="alert">{trouble}</p>}
      </div>
    </Dialog>
  );
}
