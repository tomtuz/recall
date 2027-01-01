import { AddCard, CodeBlock, Formula, RichTextRendered } from "./lazyCards.ts";
import onDemand from "./onDemand.ts";
import { recall } from "./persist.ts";
import { isOtherPair, openFontPair } from "./useFontPair.ts";

// Card text shown rich or edited needs TipTap, KaTeX and highlight.js: the screens and the
// dialog that do arrive on demand, so Today and the library open without them. A link loads the
// screen it asks for with the page; the others follow a moment later (fetchAhead).
export const CourseScreen = onDemand(() => import("./screens/CourseScreen.tsx"));
export const TopicScreen = onDemand(() => import("./screens/TopicScreen.tsx"));
export const AiPanel = onDemand(() => import("./components/AiPanel.tsx"));
export const LookDialog = onDemand(() => import("./components/LookDialog.tsx"));
export const PrivacyChoices = onDemand(() => import("./components/PrivacyChoices.tsx"));
export const StatsScreen = onDemand(() => import("./themes/screens/Stats.tsx"));
// Print-sheet preview screen, never linked from Recall
export const CardSheetScreen = onDemand(() => import("./screens/CardSheetScreen.tsx"));

export const ThemesPage = onDemand(() => import("./themes/ThemesPage.tsx"));

type Ahead = { preload: () => Promise<unknown> };
const WAITS = new Set<Ahead>([TopicScreen]);
const PARTS: Record<string, Ahead[]> = {
  topic: [TopicScreen],
  topics: [CourseScreen],
  add: [AddCard],
  study: [RichTextRendered, Formula],
  stats: [StatsScreen],
};

/** What a Recall address is drawn with. */
function partsOf(hash: string) {
  const asked = new URLSearchParams(hash.split("?")[1] ?? "");
  const view = asked.get("view") || "today";
  const screen = import.meta.env.DEV && view === "motion" ? "study" : view;
  const wanted: Ahead[] = [ThemesPage, ...(Object.hasOwn(PARTS, screen) ? PARTS[screen] : [])];
  return { asked, wanted };
}

/** What the current URL opens on: fetched beside the page, not once the page has run. The page
 *  waits only for a card's own screen and another font pair; the rest comes in under its header. */
export function preloadOpening() {
  const { asked, wanted } = partsOf(window.location.hash);
  const fonts = asked.get("fonts") ?? recall<{ fonts?: string } | null>("look-2")?.fonts;
  const started = wanted.map((screen) => ({ screen, ready: screen.preload() }));
  // one that fails is asked for again, and reported, when it is drawn
  for (const { ready } of started) ready.catch(() => {});
  return Promise.all([
    ...started.filter(({ screen }) => WAITS.has(screen)).map(({ ready }) => ready),
    isOtherPair(fonts) && openFontPair(fonts).catch(() => {}),
  ]);
}

const STIRS = ["pointermove", "pointerdown", "wheel", "touchmove", "scroll", "keydown"];

/** Resolves when nothing was moved, pressed or scrolled for `ms` and the browser has a pause. */
const still = (ms: number, signal: AbortSignal) =>
  new Promise((ready) => {
    const idle = window.requestIdleCallback ?? setTimeout;
    let timer = 0;
    const wait = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => signal.aborted || idle(ready), ms);
    };
    for (const stir of STIRS)
      window.addEventListener(stir, wait, { capture: true, passive: true, signal });
    wait();
  });

const POINTS = ["pointerover", "pointerdown", "focusin"];
const DWELL_MS = 60; // a pointer that only passes over a link asks for nothing

/** A link that is pointed at, pressed or reached by key: its page is fetched before the click. */
function fetchPointed(signal: AbortSignal) {
  let timer = 0;
  const point = ({ type, target }: Event) => {
    window.clearTimeout(timer);
    const link =
      target instanceof Element && target.closest<HTMLAnchorElement>('a[href*="recall?"]');
    if (!link) return;
    const fetch = () => {
      for (const part of partsOf(link.hash).wanted) part.preload().catch(() => {});
    };
    if (type === "pointerover") timer = window.setTimeout(fetch, DWELL_MS);
    else fetch();
  };
  for (const kind of POINTS)
    window.addEventListener(kind, point, { capture: true, passive: true, signal });
}

/** Fetches what draws and edits rich cards while the reader leaves the page still, so the first
 *  tap on Study draws a card at once; one part at a time, for each holds the page up a little.
 *  settings: gets the settings window ready. Not where the reader saves data. Returns how to call
 *  it off. */
export function fetchAhead(settings: () => Promise<unknown>) {
  const visit = new AbortController();
  fetchPointed(visit.signal);
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (connection?.saveData) return () => visit.abort();
  const wanted: Ahead[] = [
    RichTextRendered,
    Formula,
    { preload: settings },
    AddCard,
    CodeBlock,
    CourseScreen,
    TopicScreen,
    StatsScreen,
  ];
  const fetch = async () => {
    for (const [i, screen] of wanted.entries()) {
      const pause = new AbortController();
      await still(i ? 400 : 1500, AbortSignal.any([visit.signal, pause.signal]));
      pause.abort();
      if (visit.signal.aborted) return;
      await screen.preload();
    }
  };
  fetch().catch(() => {});
  return () => visit.abort();
}
