// When the mentor speaks up by itself: at the first page of a visit, after some moments
// (remarks.js), and when a card stays unanswered for long. Returns what it
// has said to this viewer on this visit, the newest last. A word whose card has moved on stays
// as plain text (past: true): it offers nothing and is not announced again.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { onMoment } from "./moments.ts";
import type { StageCard } from "./onStage.ts";
import { type RemarkRun, remarkOn, stillTrue } from "./remarks.ts";
import type useRecallApp from "./useRecallApp.ts";

type RecallApp = ReturnType<typeof useRecallApp>["app"];
type Remark = NonNullable<ReturnType<typeof remarkOn>>;
/** who: the viewer it was said to. at: the page and the card it was said on. */
export type SpokenWord = Remark & { id: number; who: string; at: string; past?: boolean };

const PAUSE = 20000; // ms of silence between two words that can wait
const STUCK = 25000;
let greeted = false; // once for each visit
let count = 0;
const whoIs = (viewer: { key?: string } | null | undefined) => viewer?.key ?? "guest";
const asHistory = ({ id, who, at, text, mood }: SpokenWord): SpokenWord => ({
  ...{ id, who, at, text, mood },
  past: true,
});

export default function useMentorWord(
  app: RecallApp,
  stage: StageCard,
  view: string,
): SpokenWord[] {
  const [words, setWords] = useState<SpokenWord[]>([]);
  const run = useRef<RemarkRun & { at: number }>({ streak: 0, missed: 0, wrote: 0, at: -PAUSE });
  const asked = stage && !stage.revealed ? stage.id : null;
  const at = `${view}/${asked ?? ""}`;
  const who = whoIs(app.viewer);
  const [seen, setSeen] = useState({ state: app.state, who, at });
  if (seen.state !== app.state || seen.who !== who || seen.at !== at) {
    setSeen({ state: app.state, who, at });
    const over = (word: SpokenWord) =>
      !word.past &&
      ((word.here && word.at !== at) ||
        (word.greeting && word.who === who && !stillTrue(word, app)));
    if (words.some(over)) setWords(words.map((word) => (over(word) ? asHistory(word) : word)));
  }
  const now = useRef({ app, at });
  useLayoutEffect(() => {
    now.current = { app, at };
  }, [app, at]);

  const hear = useCallback((kind: string, detail: Record<string, unknown> = {}) => {
    const remark = remarkOn(kind, detail, run.current, () => now.current.app);
    if (!remark) return;
    const time = performance.now();
    if (!remark.always && time - run.current.at < PAUSE) return;
    run.current.at = time;
    count += 1;
    const { app: open, at: place } = now.current;
    const viewer = "viewer" in detail ? (detail.viewer as RecallApp["viewer"]) : open.viewer;
    const word: SpokenWord = { ...remark, id: count, who: whoIs(viewer), at: place };
    setWords((all) => [...all.slice(-3), word]);
  }, []);

  useEffect(() => {
    const off = onMoment(hear);
    return () => {
      off();
    };
  }, [hear]);
  useEffect(() => {
    if (!greeted && view === "today") hear("arrived");
    greeted = true;
  }, [view, hear]);
  useEffect(() => {
    if (!asked) return undefined;
    const timer = setTimeout(() => hear("stuck"), STUCK);
    return () => clearTimeout(timer);
  }, [asked, hear]);
  return useMemo(() => words.filter((word) => word.who === who), [words, who]);
}
