import { memo, type ReactNode } from "react";
import type { AppHealth } from "../appHealth.ts";
import Button from "../components/Button.tsx";
import EmptyState from "../components/EmptyState.tsx";
import PartGuard from "../components/PartGuard.tsx";
import ScrollArea from "../components/ScrollArea.tsx";
import { AddCard } from "../lazyCards.ts";
import { CourseScreen, StatsScreen, TopicScreen } from "../lazyScreens.ts";
import { atHome } from "../oneHome.ts";
import { href, type RecallRoute } from "../route.ts";
import { ProfileScreen, SecurityScreen } from "../screens/AccountScreens.tsx";
import { courseById, isLost, isOwner, mayLook, mayStudy, studyQueue, topicsOf } from "../store.ts";
import type useRecallApp from "../useRecallApp.ts";
import { useLayouts } from "./layouts.ts";
import Front from "./screens/Front.tsx";
import Home from "./screens/Home.tsx";
import Library from "./screens/Library.tsx";
import Study from "./screens/Study.tsx";
import StudyAsk from "./screens/StudyAsk.tsx";
import Today from "./screens/Today.tsx";
import styles from "./ThemesPage.module.css";
import { THEMES } from "./themes.ts";

const NEEDS_LOGIN = new Set(["today", "study", "study-ask", "stats", "add", "profile", "security"]);

type Controller = ReturnType<typeof useRecallApp>;
export type RecallApp = Controller["app"] & AppHealth;
type BarExtra = {
  [key: string]: unknown;
};
export type BarFn = (extra?: BarExtra) => ReactNode;
export type ThemePages = {
  Surface: React.ComponentType<{ bar?: ReactNode; narrow?: boolean; children?: ReactNode }>;
  EmptyState?: React.ComponentType<{
    level?: number;
    title: string;
    actions?: ReactNode;
    children?: ReactNode;
    framed?: boolean;
  }>;
  emptyProps?: { framed?: boolean };
  Front?: React.ComponentType<{
    app: RecallApp;
    look?: string;
    bar: BarFn;
    design: string;
    welcome?: string;
  }>;
  Today: React.ComponentType<{ app: RecallApp; look?: string; bar: BarFn; design: string }>;
  Library: React.ComponentType<{
    app: RecallApp;
    look?: string;
    bar: BarFn;
    design: string;
    courseId?: number | null;
    find?: string | null;
  }>;
  Study: React.ComponentType<{ app: RecallApp; look?: string; bar: BarFn; design: string }>;
  AddCard: React.ComponentType<{
    app: RecallApp;
    look?: string;
    bar: BarFn;
    design: string;
    courseId?: number | null;
    topicId?: number | null;
    cardId?: number | null;
  }>;
};

export const SHARED: ThemePages = {
  Surface: ({ bar, narrow, children }) => (
    <>
      {bar}
      {narrow ? (
        <div data-swipe-window="fixed">
          <main className={styles.whole}>
            <ScrollArea restore="page" contentClassName={styles.narrow}>
              {children}
            </ScrollArea>
          </main>
        </div>
      ) : (
        children
      )}
    </>
  ),
  Front,
  Today,
  Library,
  Study,
  AddCard,
};

/** One page. A window or a message opening over it leaves it as it is. */
const PageScreen = memo(function PageScreen({
  view,
  route,
  look,
  app,
  bar,
  pages,
  active = true,
}: {
  view: string;
  active?: boolean;
  route: RecallRoute;
  look?: string;
  app: RecallApp;
  bar: BarFn;
  pages: ThemePages;
}) {
  const { Surface } = pages;
  const design = route.looks.design ?? "";
  const wearProps = { app, look, bar, design };
  const layouts = useLayouts();
  if (view === "today" && !app.viewer && pages.Front)
    return (
      <Surface>
        <pages.Front {...wearProps} welcome={layouts?.layout?.id ?? THEMES[design]?.welcome} />
      </Surface>
    );
  const course = courseById(app.state, route.course);
  const trying = view === "study" && (route.only ? mayLook : mayStudy)(app.viewer, course);
  // nothing to study in what is not there for this reader, guests too: the course page says so
  const lost = view === "study" && isLost(app.state, app.viewer, route.course);
  if (NEEDS_LOGIN.has(view) && !app.viewer && !trying && !lost) {
    const Empty = pages.EmptyState ?? EmptyState;
    return (
      <Surface narrow bar={bar()}>
        <Empty
          {...pages.emptyProps}
          level={1}
          title="Log in to continue"
          actions={
            <>
              <Button variant="strong" aria-haspopup="dialog" onClick={() => app.openAuth("login")}>
                Log in
              </Button>
              <Button variant="quiet" href={href("library")}>
                Browse public courses
              </Button>
            </>
          }
        >
          Your study queue, progress and account live behind your login.
        </Empty>
      </Surface>
    );
  }
  if (view === "profile" || view === "security") {
    const Account = view === "profile" ? ProfileScreen : SecurityScreen;
    return (
      <Surface key={view} narrow bar={bar()}>
        <Account key={app.viewer?.key} app={app} />
      </Surface>
    );
  }
  // Keep the owner's quick deck window. Shared courses and topic management use the
  // same permission checks and actions as Books, including unavailable links.
  if (
    view === "topic" ||
    view === "topics" ||
    lost ||
    (view === "course" && !isOwner(app.viewer, course))
  ) {
    return (
      <Surface narrow bar={bar()} key={`${view}/${route.course}/${route.topic}`}>
        <PartGuard at={route.key}>
          {view === "topic" ? (
            <TopicScreen
              key={`${app.viewer?.key}-${route.course}-${route.topic}`}
              app={app}
              courseId={route.course}
              topicId={route.topic ?? topicsOf(app.state, route.course)[0]?.id}
            />
          ) : (
            <CourseScreen app={app} courseId={route.course} />
          )}
        </PartGuard>
      </Surface>
    );
  }
  let page = <pages.Today {...wearProps} />;
  if (view === "library" || view === "course")
    page = (
      <pages.Library
        key={app.viewer?.id ?? "guest"}
        {...wearProps}
        courseId={view === "course" ? route.course : null}
        find={view === "library" ? route.find : null}
      />
    );
  if (atHome(view, app.viewer))
    page = (
      <Home
        key={app.viewer?.id}
        {...{ app, design, bar }}
        courseId={view === "course" ? route.course : null}
        find={view === "today" ? route.find : null}
        explore={new URLSearchParams(route.key.split("?")[1]).get("tab") === "others"}
      />
    );
  if (view === "study") page = <pages.Study {...wearProps} />;
  if (view === "study-ask")
    page = <StudyAsk {...{ look, design, bar }} due={studyQueue(app.state, app.viewer).length} />;
  if (view === "stats")
    page = (
      <StatsScreen key={app.viewer?.id} app={app} bar={bar} ground={styles.whole} active={active} />
    );
  if (view === "add")
    page = (
      <pages.AddCard
        key={`${app.viewer?.key}-${route.course}-${route.topic}-${route.card}`}
        {...wearProps}
        courseId={route.course}
        topicId={route.topic}
        cardId={route.card}
      />
    );
  return (
    <PartGuard
      at={route.key}
      lost={(note) => (
        <Surface narrow bar={bar()}>
          {note}
        </Surface>
      )}
    >
      <Surface>{page}</Surface>
    </PartGuard>
  );
});

export default PageScreen;
