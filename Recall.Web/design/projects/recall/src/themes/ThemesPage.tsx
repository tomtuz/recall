import { Suspense, useCallback, useMemo, useState } from "react";
import AppDialogs from "../AppDialogs.tsx";
import { arrivalOf, whoIsHere } from "../appHealth.ts";
import { setBrand, useBrand } from "../brand.ts";
import DialogSlot from "../components/DialogSlot.tsx";
import PageNotes from "../components/PageNotes.tsx";
import type { ReviewSetting } from "../components/ReviewBox.tsx";
import SkipLink from "../components/SkipLink.tsx";
import TabBar from "../components/TabBar.tsx";
import { PageToasts } from "../components/ToastRegion.tsx";
import { FONTS } from "../fonts.ts";
import type { FrontLook } from "../frontLook.ts";
import { LookDialog, PrivacyChoices } from "../lazyScreens.ts";
import Mentor from "../Mentor.tsx";
import { atHome } from "../oneHome.ts";
import { useCardOpen } from "../onStage.ts";
import { OpenSettings } from "../openSettings.ts";
import { recall, remember } from "../persist.ts";
import { useSwipeNav } from "../phoneNav.ts";
import type { PageController } from "../RecallPage.tsx";
import ReviewSettings from "../ReviewSettings.tsx";
import { type RecallRoute, wear, wearDesign } from "../route.ts";
import softly from "../softly.ts";
import { studyQueue } from "../store.ts";
import { DONE } from "../toasts.ts";
import useLook, { lookSettings } from "../useLook.ts";
import useSettingsWindow from "../useSettingsWindow.ts";
import DressedPage, { PLAIN_WALL } from "./DressedPage.tsx";
import { FrontContext } from "./frontAppearance.ts";
import LayoutHeader from "./LayoutHeader.tsx";
import { useLayouts, withoutSavedBackground } from "./layouts.ts";
import PageArrival from "./PageArrival.tsx";
import PageScreen, { type BarFn } from "./PageScreen.tsx";
import PagesBeside from "./PagesBeside.tsx";
import {
  GROUND_PAGES,
  GROUNDS,
  groundParts,
  keepGround,
  keptGrounds,
  usualLabel,
  wearBase,
} from "./pageBackgrounds.ts";
import styles from "./ThemesPage.module.css";
import { LOOK_NAMES, lookOf, PAGE_NAMES, THEMES } from "./themes.ts";
import usePageDress from "./usePageDress.ts";

type StudyLook = {
  value: string;
  options: { value: string; label: string }[];
  onChange: (id: string) => void;
};

const named = (ids: string[], names: Record<string, string>) =>
  ids.map((value) => ({ value, label: names[value] ?? value }));

const stay = () => {};

type PageProps = {
  route: RecallRoute;
  controller: PageController;
  savedFront: FrontLook;
  /** the layouts before this page's own settings: what the pages beside it start from */
  raw?: NonNullable<ReturnType<typeof useLayouts>>;
};

/** Recall in one of its themes: every page is the same one in all of them, in other colours and
 *  pictures. A page is as tall as the window; what is longer scrolls in a part of it. */
export default function ThemesPage({ route, controller, savedFront, raw }: PageProps) {
  const { app, toasts, dialog, closeDialog, account, reset } = controller;
  const { state, viewer } = app;
  const arrival = arrivalOf(app);
  const mixed = useLayouts();
  const design = route.looks.design ?? "";
  const preview = mixed?.sample;
  const swipes = useSwipeNav();
  const cardOpen = useCardOpen();
  const [statsReady, setStatsReady] = useState<HTMLDivElement | null>(null);
  const liveStats = Boolean(
    statsReady && swipes && !cardOpen && raw && !preview && viewer && route.view === "stats",
  );
  const { mentor } = useBrand();
  const books = design === "books";
  const [picked, choose] = useLook(route.key, !books || mixed?.base !== "books", !!preview);
  const [kept, setKept] = useState(keptGrounds);
  const [cards, setCards] = useState<Record<string, string>>(() => recall("study-looks", {}));
  const dress = usePageDress({ route, app, mixed, savedFront, picked, kept, cards });
  const { place, layouts, front, room, background, ground, scheme, fonts, view, page, look } =
    dress;
  const {
    settings,
    openSettings: openWindow,
    closeSettings,
    prepareSettings,
  } = useSettingsWindow(design, place);
  const openSettings = preview?.openSettings ?? openWindow;
  const onSettingsIntent = preview ? undefined : prepareSettings;
  const grounds = GROUNDS[design] && {
    page: place,
    value: ground ?? (background || room || front?.background ? "" : "default"),
    onChange: (id: string) => {
      const next = keepGround(design, place, id);
      if (mixed && withoutSavedBackground(mixed).choices.room) mixed.setSlot("room", "");
      if (route.looks.nightBg !== undefined) wear({ ...route.looks, nightBg: undefined });
      softly(() => setKept(next));
    },
  };
  const studyValue = lookOf(design, "study", route.looks, { study: cards[design] }) ?? "";
  const studyLook = useMemo<StudyLook>(
    () => ({
      value: studyValue,
      options: named(THEMES[design].looks.study, LOOK_NAMES),
      onChange: (id: string) => {
        setCards((prev) => {
          const next = { ...prev, [design]: id };
          remember("study-looks", next);
          return next;
        });
        if (route.looks.study !== undefined) wear({ ...route.looks, study: undefined });
      },
    }),
    [design, studyValue, route.looks],
  );

  const due = useMemo(() => (viewer ? studyQueue(state, viewer).length : 0), [state, viewer]);
  const bar = useCallback<BarFn>(
    (extra) => (
      <LayoutHeader
        {...{ app, design, due, extra }}
        dark={design === "books" ? scheme !== "light" : undefined}
        current={page}
        onSettings={openSettings}
        onSettingsIntent={onSettingsIntent}
      />
    ),
    [app, design, due, page, scheme, openSettings, onSettingsIntent],
  );
  return (
    <DressedPage dress={dress}>
      <SkipLink at={route.key} who={viewer?.id} own={PLAIN_WALL.has(view)} />
      {!preview && account && (
        <ReviewSettings
          {...{ app, route, dialog, account }}
          extra={[
            grounds && {
              label: `${GROUND_PAGES[place]} background`,
              value: groundParts(design, grounds.value)?.base ?? "default",
              options: [
                { value: "default", label: usualLabel(design, place) ?? "The page's own" },
                ...GROUNDS[design].paintings,
                ...GROUNDS[design].walls,
              ],
              onChange: (id: string | number) =>
                grounds.onChange(wearBase(design, grounds.value, String(id))),
            },
            page &&
              page !== "library" &&
              page !== "stats" &&
              !layouts?.layout &&
              !atHome(view, app.viewer) && // it has one look
              (app.viewer || page !== "today") && {
                label: PAGE_NAMES[page],
                as: "select" as const,
                value: look,
                options: named(THEMES[design].looks[page], LOOK_NAMES),
                onChange: (id: string | number) => wear({ ...route.looks, [page]: String(id) }),
              },
          ].filter((item): item is Exclude<typeof item, false | "" | undefined> => Boolean(item))}
          more={
            books
              ? (lookSettings(picked, choose) as ReviewSetting[])
              : [{ label: "Fonts", value: fonts, options: FONTS, onChange: choose("fonts") }]
          }
          onReset={() => {
            reset?.();
            app.toast("Sample data reset.", DONE);
          }}
        />
      )}
      {/* one for all pages: it is there already when the next page is asked for, so the old page
            stays until that one has arrived; a new one per page showed its empty fallback */}
      <Suspense
        fallback={
          <>
            {bar()}
            <main aria-busy="true" />
          </>
        }
      >
        <OpenSettings value={openSettings}>
          <FrontContext value={front}>
            <PageArrival {...{ app, view, bar }} scheme={THEMES[design].scheme} pages={dress.pages}>
              {liveStats ? (
                <>
                  {bar()}
                  <div className={styles.statsSpace} data-stats-space="" />
                </>
              ) : (
                <PageScreen {...{ view, route, look, app, bar }} pages={dress.pages} />
              )}
            </PageArrival>
          </FrontContext>
        </OpenSettings>
      </Suspense>
      <PageNotes
        offline={app.offline}
        error={arrival === "failed" ? "" : app.loadError}
        onRetry={app.reload}
      />
      <TabBar
        {...whoIsHere(app)}
        current={page === "editor" ? "library" : page}
        {...{ due, view }}
        onSettings={openSettings}
        onProfile={() => app.openProfile("profile")}
        onLogin={() => app.openAuth("login")}
      />
      {raw && !preview && arrival === "here" && (
        <PagesBeside
          {...{ raw, controller, view, picked, kept, cards, liveStats, setStatsReady }}
        />
      )}
      {!preview && (
        <>
          {arrival === "here" && <Mentor {...{ app, route, design }} />}
          {toasts && <PageToasts toasts={toasts} onCard={view === "study"} />}
          <DialogSlot at={settings ? "settings" : undefined} onClose={closeSettings}>
            {settings && (
              <LookDialog
                startOnCard={settings === "card"}
                design={design}
                over={view === "study" ? "study" : "page"}
                look={{ ...picked, mentor }}
                choose={(key) =>
                  key === "mentor"
                    ? (id: string) => setBrand({ mentor: id })
                    : choose(key as Parameters<typeof choose>[0])
                }
                onDesign={wearDesign}
                study={studyLook}
                grounds={grounds}
                privacy={
                  app.reports && (
                    <PrivacyChoices reports={app.reports} sharing={app.reports.sharing} />
                  )
                }
                onClose={closeSettings}
              />
            )}
          </DialogSlot>
        </>
      )}
      {(!preview || dialog) && <AppDialogs app={app} dialog={dialog} close={closeDialog ?? stay} />}
    </DressedPage>
  );
}
