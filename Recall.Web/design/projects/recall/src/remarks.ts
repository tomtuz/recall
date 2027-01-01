// What the mentor has to say about a moment (moments.ts), or null: most moments pass without a
// word. A remark is a tip (tips.ts) that may also have
// always: said even right after another one; here: only while the same card or page is open;
// to: which of the page's own tips its "next" leads to; greeting: it is the first tip of Today.
import type { Viewer } from "./cardProtocol.ts";
import { href } from "./route.ts";
import { studyQueue } from "./store.ts";
import { tipsFor } from "./tips.ts";
import type useRecallApp from "./useRecallApp.ts";

type RecallApp = ReturnType<typeof useRecallApp>["app"];

export type RemarkRun = {
  streak: number;
  missed: number;
  wrote: number;
};

type RatedDetail = {
  rating?: string;
  first?: boolean;
  left?: number;
  tally?: Record<string, number>;
};

type RemarkDetail = RatedDetail & {
  viewer?: Viewer | null;
  count?: number;
};

type Remark = {
  text: string;
  mood?: string;
  always?: boolean;
  here?: boolean;
  greeting?: boolean;
  to?: number;
  href?: string;
  action?: string;
  next?: string;
  onSelect?: () => void;
};

const firstTip = (app: RecallApp) => tipsFor(app, { view: "today" }, null)[0];

/** A greeting names a card that waits: is it still the one to answer next? */
export function stillTrue(remark: Remark, app: RecallApp): boolean {
  const tip = firstTip(app);
  return tip.text === remark.text && tip.href === remark.href;
}

const study = { href: href("study"), action: "Study" };
const cards = (n: number) => `${n} ${n === 1 ? "card" : "cards"}`;

/** run: what this visit has seen so far, { streak, missed, wrote }. */
function rated({ rating, first, left, tally = {} }: RatedDetail, run: RemarkRun): Remark | null {
  if (first) Object.assign(run, { streak: 0, missed: 0 });
  const slipped = rating === "again";
  run.streak = slipped ? 0 : run.streak + 1;
  if (slipped) run.missed += 1;
  if (left === 0) {
    const all = Object.values(tally).reduce((sum, n) => sum + n, 0);
    const kept = all - (tally.again ?? 0);
    return {
      text:
        kept === all
          ? `All ${cards(all)} remembered. Rest now: sleep does the next part.`
          : `${kept} of ${all} remembered. ${all - kept === 1 ? "The other one comes" : "The others come"} back today.`,
      mood: kept === all ? "pleased" : "noticing",
      always: true,
    };
  }
  if (slipped && run.missed === 1)
    return {
      text: "That one slipped, and that is fine. It comes back today.",
      mood: "concerned",
      always: true,
    };
  if (slipped && run.missed === 3)
    return {
      text: "Three have slipped. A short break may help more than another try.",
      mood: "concerned",
    };
  if (run.streak === 5)
    return { text: "Five in a row. You know more than you think.", mood: "pleased" };
  if (run.streak === 12) return { text: "Twelve in a row, not one slipped.", mood: "pleased" };
  return null;
}

const REMARKS: Record<
  string,
  (detail: RemarkDetail, run: RemarkRun, app: () => RecallApp) => Remark | null
> = {
  arrived: (_, __, app) => ({
    ...firstTip(app()),
    greeting: true,
    mood: "noticing",
    to: 1,
  }),
  registered: (_, __, app) => ({
    text: "Welcome! Begin small: one course, three cards. Tomorrow you will see what stayed.",
    onSelect: () => app().newCourse(),
    action: "New course",
    mood: "pleased",
    always: true,
  }),
  returned({ viewer }, _, app) {
    const due = studyQueue(app().state, viewer ?? null).length;
    return due
      ? { text: `${cards(due)} waited for you.`, ...study, mood: "noticing", always: true }
      : null;
  },
  rated,
  stuck: () => ({
    text: "Stuck? I have a clue, never the answer.",
    next: "Give me a clue",
    mood: "concerned",
    to: 1,
    here: true,
  }),
  wrote({ count = 0 }, run) {
    run.wrote += count;
    if (count > 1)
      return {
        text: `${cards(count)} more. The first of them can be studied now.`,
        mood: "pleased",
      };
    if (run.wrote === 1)
      return { text: "A good start. The next one is always easier.", mood: "pleased" };
    return run.wrote === 5
      ? { text: "Five cards written. Enough for a first round.", mood: "pleased" }
      : null;
  },
  course: () => ({
    text: "A new course. Give it one topic, then write one card.",
    mood: "pleased",
  }),
};

export const remarkOn = (
  kind: string,
  detail: RemarkDetail,
  run: RemarkRun,
  app: () => RecallApp,
): Remark | null => REMARKS[kind]?.(detail, run, app) ?? null;
