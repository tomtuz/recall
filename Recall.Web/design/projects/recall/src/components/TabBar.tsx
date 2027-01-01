import { useRef } from "react";
import { useCardOpen } from "../onStage.ts";
import { useSwipeNav } from "../phoneNav.ts";
import { href } from "../route.ts";
import { litPage, swipePages, swipeTo, turnsAt } from "../swipePages.ts";
import useTabs from "../useTabs.ts";
import { IconLibrary, IconStats, IconStudy, IconToday } from "./Icons.tsx";
import LiftGrip from "./LiftGrip.tsx";
import useSlide from "./slide.ts";
import styles from "./TabBar.module.css";
import TabBarSlot from "./TabBarSlot.tsx";
import TabMenu from "./TabMenu.tsx";
import useCardLift from "./useCardLift.ts";
import usePageSwipe from "./usePageSwipe.ts";

const ICONS: Record<string, typeof IconToday> = {
  today: IconToday,
  library: IconLibrary,
  study: IconStudy,
  stats: IconStats,
};

type TabBarProps = {
  user?: unknown;
  current: string;
  due?: number;
  /** the address's own page: only the pages of the row themselves turn under a finger */
  view?: string;
  onSettings?: () => void;
  onProfile?: () => void;
  onLogin?: () => void;
  /** nobody knows yet who is here: the menu leaves the account out */
  waiting?: boolean;
  preview?: boolean | "swipe";
};

/** A phone's pages, at the bottom where the thumb is; the header keeps the name and the account.
 *  Drawn only where useTabs() says so; under the window's foot while a card is studied (data-card-view):
 *  the card has the whole screen, and pushed up it brings the row out (useCardLift). A page's ThumbRow stands on top of it. Study shows how many cards wait.
 *  Its last place is a TabMenu, and a swipe turns the page, unless phoneNav.ts says the older row. preview: drawn in place (the gallery). */
export default function TabBar({
  user = undefined,
  current: open,
  due = 0,
  view = "",
  onSettings = undefined,
  onProfile = undefined,
  onLogin = undefined,
  waiting = false,
  preview = false,
}: TabBarProps) {
  const current = litPage(open, user) ?? "";
  const links = useRef<HTMLElement | null>(null);
  const cardView = useCardOpen() && !preview;
  const grip = useRef<HTMLButtonElement | null>(null);
  const lift = useCardLift(links, grip, useTabs() && cardView);
  useSlide(links, "tabbar", current, "::before");
  const chosen = useSwipeNav();
  const swipe = preview ? preview === "swipe" : chosen;
  const pages = swipePages(user);
  const tabs = swipe ? pages.slice(0, 3) : pages; // a fourth page is in the menu
  const turns = chosen && !preview && !cardView && turnsAt(view);
  usePageSwipe(links, { pages, current, on: turns });
  const at = pages.findIndex((page) => page.id === current);
  const beside = { before: swipeTo(pages, at, -1), after: swipeTo(pages, at, 1) };
  return (
    <>
      {!preview && <TabBarSlot cardView={cardView} />}
      {cardView && <LiftGrip ref={grip} lifted={lift.lifted} onClick={lift.turn} />}
      <nav
        data-visit-part="nav"
        ref={links}
        className={styles.tabs}
        aria-label="Main"
        data-tabs=""
        data-card-view={cardView || undefined}
        data-preview={preview ? "" : undefined}
      >
        {tabs.map(({ id, name, view: to }) => {
          const Icon = ICONS[id];
          const count = id === "study" ? due : 0;
          return (
            <a
              key={id}
              className={styles.tab}
              data-slide={id}
              href={href(to)}
              aria-current={current === id ? "page" : undefined}
            >
              <span className={styles.icon}>
                <Icon size={22} />
                {count > 0 && (
                  <span className={styles.count}>
                    {count > 99 ? "99+" : count}
                    <span className={styles.srOnly}> due</span>
                  </span>
                )}
              </span>
              {name}
            </a>
          );
        })}
        {swipe && (
          <TabMenu
            user={user}
            current={current}
            hides={tabs.length < pages.length ? pages[3].id : undefined}
            onSettings={onSettings}
            onProfile={waiting ? undefined : onProfile}
            onLogin={waiting ? undefined : onLogin}
          />
        )}
        {turns && tabs.length === 3 && <span aria-hidden="true" data-swipe-mark="" />}
        {/* named in the room a page leaves while a finger moves it */}
        {turns &&
          at >= 0 &&
          (["before", "after"] as const).map(
            (side) =>
              beside[side] && (
                <span key={side} className={styles.peek} data-side={side} aria-hidden="true">
                  <span>{beside[side].name}</span>
                </span>
              ),
          )}
      </nav>
    </>
  );
}
