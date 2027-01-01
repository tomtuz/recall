import {
  memo,
  type Ref,
  Suspense,
  startTransition,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import TabBarSlot from "../components/TabBarSlot.tsx";
import { ThumbSlot } from "../components/ThumbRow.tsx";
import { ListVisit } from "../listVisit.ts";
import { atHome } from "../oneHome.ts";
import { useCardOpen } from "../onStage.ts";
import { PageDraft } from "../pageDraft.ts";
import { useSwipeNav } from "../phoneNav.ts";
import type { PageController } from "../RecallPage.tsx";
import { href } from "../route.ts";
import { type SwipePage, swipePageOf, swipePages, swipeTo, turnsAt } from "../swipePages.ts";
import type useLook from "../useLook.ts";
import { ActiveStudy } from "../useStudySession.ts";
import DressedPage from "./DressedPage.tsx";
import { FrontContext } from "./frontAppearance.ts";
import { resolvedLayout, type useLayoutState } from "./layouts.ts";
import PageScreen from "./PageScreen.tsx";
import styles from "./PagesBeside.module.css";
import type { KeptGrounds } from "./pageBackgrounds.ts";
import usePageDress from "./usePageDress.ts";
import usePageLayouts from "./usePageLayouts.ts";
import useSamePlace from "./useSamePlace.ts";

const REST = 700; // ms after a page came until the first one beside it is drawn
const NEXT = 120; // and between two of them
const LEFT = 120; // and until the page just left is drawn here again
const KEPT = 240; // and until the copy of the page that came is not: it covers that one first

type Layouts = ReturnType<typeof useLayoutState>;
type Shared = {
  raw: Layouts;
  app: PageController["app"];
  picked: ReturnType<typeof useLook>[0];
  kept: KeptGrounds;
  cards: Record<string, string>;
};

const bar = () => <div className={styles.bar} />;

/** One page as it will stand when a finger has brought it, without header and bottom row. */
const Beside = memo(function Beside({
  view,
  raw,
  app,
  picked,
  kept,
  cards,
  live,
  ready,
}: Shared & { view: string; live: boolean; ready?: Ref<HTMLDivElement> }) {
  const [slot, setSlot] = useState<Element | null>(null);
  const own = useMemo(() => {
    const route = {
      ...raw.original,
      view,
      course: null,
      topic: null,
      card: null,
      find: null,
      key: href(view),
    };
    return { ...raw, ...resolvedLayout(route, Boolean(app.viewer), raw.choices), original: route };
  }, [raw, view, app.viewer]);
  const { layouts, saved } = usePageLayouts({ app }, own);
  const { route } = layouts;
  const dress = usePageDress({
    route,
    app,
    mixed: layouts,
    savedFront: saved,
    picked,
    kept,
    cards,
  });
  // drawn by a frame of its own (RecallPage)
  if (
    layouts.layout?.id === "books" &&
    !["stats", "study-ask"].includes(view) &&
    !atHome(view, app.viewer)
  )
    return null;
  return (
    <DressedPage dress={dress} className={styles.frame}>
      <ThumbSlot value={slot}>
        <FrontContext value={dress.front}>
          <PageScreen
            {...{ view, route, app, bar }}
            look={dress.look}
            pages={dress.pages}
            active={live}
          />
        </FrontContext>
      </ThumbSlot>
      <TabBarSlot ref={setSlot} />
      <div ref={ready} className={styles.foot} />
    </DressedPage>
  );
});

/** What the pages beside are drawn from: turning a page changes none of it, so none is drawn again.
 *  The address of the open page is in `raw`, and each page beside has one of its own. */
function useShared({ raw, app, picked, kept, cards }: Shared) {
  const { looks } = raw.original;
  const [same, setSame] = useState(raw);
  const changed =
    same.choices !== raw.choices ||
    same.saved !== raw.saved ||
    JSON.stringify(same.original.looks) !== JSON.stringify(looks);
  if (changed) setSame(raw);
  const base = changed ? raw : same;
  // the open page comes first: these follow a change of it a little later
  return useDeferredValue(
    useMemo(() => ({ raw: base, app, picked, kept, cards }), [base, app, picked, kept, cards]),
  );
}

type PagesBesideProps = Omit<Shared, "app"> & {
  controller: PageController;
  view: string;
  liveStats: boolean;
  setStatsReady: Ref<HTMLDivElement>;
};

/** The pages a finger can turn to, drawn ahead while nothing else happens, one at a time, and kept:
 *  Stats keeps the same calendar and scroll area when it comes to the front. */
export default function PagesBeside({
  controller,
  view,
  liveStats,
  setStatsReady,
  ...rest
}: PagesBesideProps) {
  const root = useRef<HTMLDivElement | null>(null);
  const visit = useContext(ListVisit);
  const { app } = controller;
  const cardOpen = useCardOpen();
  const on = useSwipeNav() && !cardOpen && turnsAt(view);
  const pages = swipePages(app.viewer);
  const at = pages.findIndex((page) => page.id === swipePageOf(view));
  const [drawn, setDrawn] = useState<string[]>([]);
  // the nearest first; the open page itself last, for when it is left
  const ahead = (id: string) =>
    (pages.findIndex((page) => page.id === id) - at + pages.length) % pages.length;
  const far = (id: string) => Math.min(ahead(id), pages.length - ahead(id)) || 9;
  const next = pages
    .map((page) => page.id)
    .filter((id) => !drawn.includes(id))
    .sort((a, b) => far(a) - far(b))[0];
  const sideOf = (page: SwipePage) =>
    page === swipeTo(pages, at, 1)
      ? "after"
      : page === swipeTo(pages, at, -1)
        ? "before"
        : undefined;
  useEffect(() => {
    if (!on) return setDrawn([]);
    if (!next) return undefined;
    let idle: number | undefined;
    const draw = () => startTransition(() => setDrawn((ids) => [...new Set([...ids, next])]));
    const timer = window.setTimeout(
      () => {
        if (window.requestIdleCallback) idle = window.requestIdleCallback(draw);
        else draw();
      },
      drawn.length ? NEXT : REST,
    );
    return () => {
      window.clearTimeout(timer);
      if (idle !== undefined) window.cancelIdleCallback(idle);
    };
  }, [on, next, drawn.length]);
  // The open page plus three previews fit. Hiding one and showing it again makes the browser
  // lay it out on every turn. Only the four-tab layout needs to avoid painting a fifth page.
  const open = pages.length > 3 && !liveStats ? pages[at]?.id : undefined;
  const [unpainted, setUnpainted] = useState(open);
  useEffect(() => {
    if (!open) return undefined;
    const timers = [
      window.setTimeout(setUnpainted, LEFT, undefined),
      window.setTimeout(setUnpainted, KEPT, open),
    ];
    return () => timers.forEach(window.clearTimeout);
  }, [open]);
  useSamePlace(root, on, view);
  const shared = useShared({ ...rest, app });
  if (!on) return null;
  const preview = (page: SwipePage) => {
    const stats = page.id === "stats";
    const live = stats && liveStats;
    // A direct visit keeps the usual page. Offer the prepared one only after Suspense resolved.
    const ready = stats && (view !== "stats" || live) ? setStatsReady : undefined;
    return (
      <div key={page.id} data-beside={live ? undefined : ""} inert={!live} aria-hidden={!live}>
        <div
          className={styles.page}
          data-page={page.view}
          data-side={sideOf(page)}
          data-open={(open && page.id === unpainted) || undefined}
          data-live={live || undefined}
        >
          {drawn.includes(page.id) && (
            <ListVisit value={live ? visit : null}>
              <Suspense fallback={null}>
                <Beside
                  view={page.view}
                  {...shared}
                  app={live ? app : shared.app}
                  live={live}
                  ready={ready}
                />
              </Suspense>
            </ListVisit>
          )}
        </div>
      </div>
    );
  };
  return (
    <div ref={root} className={styles.beside}>
      <ActiveStudy value={null}>
        <PageDraft value={null}>
          {pages.filter((page) => page.id === "stats").map(preview)}
          {pages.filter((page) => page.id !== "stats").map(preview)}
        </PageDraft>
      </ActiveStudy>
    </div>
  );
}
