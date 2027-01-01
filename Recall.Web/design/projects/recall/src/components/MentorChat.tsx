import { type CSSProperties, useContext, useEffect, useRef, useState } from "react";
import { DialogInline } from "./dialogInline.ts";
import IconButton from "./IconButton.tsx";
import { IconClose } from "./Icons.tsx";
import styles from "./MentorChat.module.css";
import MentorFigure from "./MentorFigure.tsx";
import useModalDialog from "./useModalDialog.ts";

const THINK = 650; // ms the dots run before an answer

type MentorLine = {
  text: string;
  mine?: boolean;
  to?: number;
  next?: string;
  action?: string;
  href?: string;
  onSelect?: () => void;
};

type MentorChatProps = {
  mentor: { label: string; ground: string; src: string; srcSet: string };
  tips: MentorLine[];
  words: MentorLine[];
  fresh?: boolean;
  under?: HTMLElement;
  onClose: () => void;
  onPutAway: () => void;
};

/** Where a bubble under the mentor's button in the header stands, and its point. */
function placeUnder(host?: HTMLElement) {
  const box = host?.firstElementChild?.getBoundingClientRect();
  if (!box?.width) return undefined;
  const point = innerWidth - box.left - box.width / 2;
  return { "--under": `${box.bottom}px`, "--point": `${point}px` } as CSSProperties;
}

/** The mentor itself on a phone, over the lower part of the page, or as a bubble `under` its button: what it has said on this visit
 *  (words) and its tips for the page, asked for one at a time.
 *  fresh: the newest word is what it opens with; otherwise it adds the first tip. */
export default function MentorChat({
  mentor,
  tips,
  words,
  fresh = undefined,
  under = undefined,
  onClose,
  onPutAway,
}: MentorChatProps) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const end = useRef<HTMLDivElement | null>(null);
  const inline = useContext(DialogInline);
  const [log, setLog] = useState<MentorLine[]>(() => (fresh ? words : [...words, tips[0]]));
  const [next, setNext] = useState(() => (fresh ? (words.at(-1)?.to ?? 0) : 1));
  const [thinking, setThinking] = useState(false);
  useModalDialog(dialog, !inline);
  const [place] = useState(() => placeUnder(under));
  const last = log.at(-1);
  const ask = last?.next ?? "Another tip";

  useEffect(() => {
    if (!thinking) return undefined;
    const timer = setTimeout(() => {
      setLog((all) => [...all, tips[next % tips.length]]);
      setNext((n) => n + 1);
      setThinking(false);
    }, THINK);
    return () => clearTimeout(timer);
  }, [thinking, tips, next]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: every new line scrolls into view.
  useEffect(() => {
    if (end.current) end.current.scrollTop = end.current.scrollHeight;
  }, [log, thinking]);

  function more() {
    if (thinking) return;
    setLog((all) => [...all, { mine: true, text: ask }]);
    setThinking(true);
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the key for it is Escape (onCancel).
    <dialog
      ref={dialog}
      data-bare=""
      className={styles.chat}
      aria-label={mentor.label}
      tabIndex={-1}
      open={inline || undefined}
      data-inline={inline || undefined}
      data-under={place ? "" : undefined}
      style={place}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <div className={styles.sheet}>
        <span className={styles.figure}>
          <MentorFigure mentor={mentor} near={thinking} />
        </span>
        <header className={styles.head}>
          <strong className={styles.name}>{mentor.label}</strong>
          <IconButton label="Close" icon={<IconClose />} onClick={onClose} />
        </header>
        <div ref={end} className={styles.log} role="log" aria-live="polite">
          {log.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lines are only ever added at the end.
            <p key={i} className={styles.line} data-mine={line.mine}>
              {line.text}
            </p>
          ))}
          {thinking && (
            <p className={styles.line} data-thinking="">
              <i />
              <i />
              <i />
            </p>
          )}
        </div>
        <footer className={styles.foot}>
          {last?.action && !thinking && <Act line={last} onDone={onClose} />}
          <button type="button" className={styles.ask} onClick={more} disabled={thinking}>
            {thinking ? "…" : ask}
          </button>
          <button type="button" className={styles.away} onClick={onPutAway}>
            Put away
          </button>
        </footer>
      </div>
    </dialog>
  );
}

function Act({ line, onDone }: { line: MentorLine; onDone: () => void }) {
  if (line.href)
    return (
      <a className={styles.act} href={line.href} onClick={onDone}>
        {line.action}
      </a>
    );
  return (
    <button
      type="button"
      className={styles.act}
      onClick={() => {
        onDone();
        line.onSelect?.();
      }}
    >
      {line.action}
    </button>
  );
}
