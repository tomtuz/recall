import { lazy, type ReactNode, Suspense, useEffect, useMemo } from "react";
import { type AppHealth, rememberWho, whoIsHere } from "./appHealth.ts";
import BooksPage from "./BooksPage.tsx";
import { SoundWorkspace } from "./components/lazySound.ts";
import Opening from "./components/Opening.tsx";
import PartGuard from "./components/PartGuard.tsx";
import RootGuard from "./components/RootGuard.tsx";
import { ThemesPage } from "./lazyScreens.ts";
import { ListVisit, useListVisit } from "./listVisit.ts";
import { atHome, useHomeRoute } from "./oneHome.ts";
import { PageDraft, usePageDraft } from "./pageDraft.ts";
import { knownPage } from "./pageViews.ts";
import { type RecallRoute, useRecallRoute } from "./route.ts";
import RecallTheme from "./SiteTheme.tsx";
import { GUEST, useSoundCheckpoint, useSoundVisit } from "./soundVisit.ts";
import { StudyFinished } from "./themeAppearance.ts";
import { frontAppearance } from "./themes/frontAppearance.ts";
import { LayoutContext, useLayoutState, useOpenLayouts } from "./themes/layouts.ts";
import { groundOf } from "./themes/pageBackgrounds.ts";
import { THEMES } from "./themes/themes.ts";
import usePageLayouts from "./themes/usePageLayouts.ts";
import useRecallApp from "./useRecallApp.ts";
import { ActiveStudy, useStudyController } from "./useStudySession.ts";

// biome-ignore lint/style/noRestrictedImports: development only, left out of the build
const PlaygroundPage = import.meta.env.DEV ? lazy(() => import("./PlaygroundPage.tsx")) : null;
const SoundStudio = lazy(async () => {
  const [page] = await Promise.all([
    // biome-ignore lint/style/noRestrictedImports: the studio's page, left out of the build
    import("./components/StudyPlayground.tsx"),
    SoundWorkspace.preload(),
  ]);
  return page;
});
type RecallController = ReturnType<typeof useRecallApp>;
type RecallAppState = RecallController["app"] & AppHealth;
export type PageController = Partial<RecallController> & { app: RecallAppState };
type SoundVisit = NonNullable<ReturnType<typeof useSoundVisit>["visit"]>;

/** Top-level Recall page router; the active theme and view are read from the URL hash. */
export default function RecallPage() {
  const asked = useRecallRoute();
  const route = useMemo(() => knownPage(asked), [asked]);
  if (
    PlaygroundPage &&
    ["front-playground", "motion", "theme-playground", "theme-frame"].includes(asked.view)
  )
    return (
      <Suspense fallback={null}>
        <PlaygroundPage route={asked} />
      </Suspense>
    );
  return (
    <RootGuard at={route.key} design={route.looks.design}>
      <RecallApp route={route} />
    </RootGuard>
  );
}

function RecallApp({ route }: { route: RecallRoute }) {
  const session = useRecallApp();
  const listVisit = useListVisit(route.key, session.app.viewer?.id);
  const original = useHomeRoute(route, Boolean(whoIsHere(session.app).user));
  const draft = usePageDraft(original, session.account.key, session.app.viewer?.name);
  const controller = {
    ...session,
    reset() {
      draft.clear();
      session.reset();
    },
  };
  const { app } = controller;
  const layouts = useLayoutState(original, Boolean(whoIsHere(app).user));
  useEffect(() => rememberWho(app), [app]);
  const { sound, visit: wanted, exit } = useSoundVisit(original, app.viewer?.key ?? GUEST);
  const visit = app.ready ? wanted : null; // no cards to choose from yet
  const content = sound ? (
    <RecallTheme theme="dark">
      <Suspense fallback={null}>
        <SoundStudio tab="sound" returnToStudy={!!visit} onExit={exit} />
      </Suspense>
    </RecallTheme>
  ) : (
    <RecallScreen controller={controller} />
  );
  return (
    <StudyProvider app={app} visit={visit} paused={sound}>
      <PageDraft value={draft.fields}>
        <ListVisit value={listVisit}>
          <LayoutContext value={layouts}>{content}</LayoutContext>
        </ListVisit>
      </PageDraft>
    </StudyProvider>
  );
}

/** Visits and previews resolve explicit guest layouts and borrowed screens identically. */
export function RecallScreen({ controller }: { controller: PageController }) {
  const raw = useOpenLayouts();
  const { layouts, saved } = usePageLayouts(controller, raw);
  const { route, layout } = layouts;
  const front =
    layouts.slot === "welcome" && layout?.id === "books"
      ? frontAppearance(
          saved,
          layouts.choices,
          layouts.appearance
            ? layouts.appearance.ground
            : groundOf(saved.design, "front", undefined, route.looks.nightBg),
        )
      : null;
  const scheme = THEMES[route.looks.design ?? ""]?.scheme ?? "dark";
  const page =
    layout?.id === "books" &&
    !["stats", "study-ask"].includes(route.view) &&
    !atHome(route.view, whoIsHere(controller.app).user) ? (
      <BooksPage {...{ route, controller, front }} />
    ) : (
      <Suspense fallback={<Opening scheme={scheme} />}>
        <PartGuard
          at={route.looks.design}
          lost={(note) => (
            <RecallTheme theme={THEMES[route.looks.design ?? ""]?.scheme}>{note}</RecallTheme>
          )}
        >
          <ThemesPage route={route} controller={controller} savedFront={saved} raw={raw} />
        </PartGuard>
      </Suspense>
    );
  return <LayoutContext value={layouts}>{page}</LayoutContext>;
}

type StudyProviderProps = {
  app: RecallAppState;
  visit: SoundVisit | null;
  paused: boolean;
  children: ReactNode;
};

// Keep this mounted across appearance changes to preserve the card, tally and Undo action.
function StudyProvider({ app, visit, paused, children }: StudyProviderProps) {
  const session = useStudyController(app, visit, paused);
  useSoundCheckpoint(visit, session.snapshot);
  return (
    <StudyFinished value={!!(visit && session.total && session.done)}>
      <ActiveStudy value={visit ? session : null}>{children}</ActiveStudy>
    </StudyFinished>
  );
}
