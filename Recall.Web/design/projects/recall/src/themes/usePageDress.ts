import { useMemo } from "react";
import { whoIsHere } from "../appHealth.ts";
import { useCardSize } from "../cardSize.ts";
import type { FrontLook } from "../frontLook.ts";
import { oneHome } from "../oneHome.ts";
import type { RecallRoute } from "../route.ts";
import { courseById, mayStudy } from "../store.ts";
import type useLook from "../useLook.ts";
import { frontAppearance } from "./frontAppearance.ts";
import { type useLayouts, withoutSavedBackground } from "./layouts.ts";
import { OWN } from "./own.ts";
import { type RecallApp, SHARED, type ThemePages } from "./PageScreen.tsx";
import { groundOf, groundPage, isNightGround, type KeptGrounds } from "./pageBackgrounds.ts";
import { lookOf, PAGE_OF, THEMES } from "./themes.ts";

type DressOptions = {
  route: RecallRoute;
  app: RecallApp;
  mixed: ReturnType<typeof useLayouts>;
  savedFront: FrontLook;
  /** the reader's own looks (useLook), backgrounds and card designs */
  picked: ReturnType<typeof useLook>[0];
  kept: KeptGrounds;
  cards: Record<string, string>;
};

/** Everything one page wears: its layout, its wall, light or dark, and which screens draw it. The
 *  page that is open and the ones drawn beside it for a swipe (PagesBeside) ask the same way. */
export default function usePageDress({
  route,
  app,
  mixed,
  savedFront: defaultFront,
  picked,
  kept,
  cards,
}: DressOptions) {
  const { state } = app;
  const viewer = whoIsHere(app).user;
  const { view } = route;
  const design = route.looks.design ?? "";
  const preview = mixed?.sample;
  // the library and its open deck, where the two pages are one
  const shown = viewer && PAGE_OF[view] === "library" && oneHome() ? "today" : view;
  const place = groundPage(shown, Boolean(viewer));
  const chosen = design === "books" ? picked : undefined;
  const choice = mixed?.appearance
    ? mixed.appearance.ground
    : groundOf(design, place, kept, route.looks.nightBg);
  const own = choice === "default" ? undefined : choice;
  const settled =
    !mixed?.appearance && !preview && (own !== undefined || kept[design]?.[place] === "default");
  const layouts = useMemo(
    () => (settled && mixed ? withoutSavedBackground(mixed) : mixed),
    [settled, mixed],
  );
  const savedFront = useMemo(
    () => (settled ? { ...defaultFront, background: "" } : defaultFront),
    [settled, defaultFront],
  );
  const front = useMemo(
    () =>
      !viewer && view === "today" ? frontAppearance(savedFront, layouts?.choices ?? {}, own) : null,
    [viewer, view, savedFront, layouts?.choices, own],
  );
  const room = front ? front.room : layouts?.choices.room;
  const background = layouts?.appearance?.background;
  const ground = background
    ? background.startsWith("night:")
      ? background.slice(6)
      : undefined
    : front
      ? front.ground
      : room
        ? undefined
        : own;
  const forest = chosen?.theme === "forest";
  const scheme =
    room || forest || isNightGround(front?.ground) || (background && isNightGround(ground))
      ? "dark"
      : (chosen?.theme ?? THEMES[design].scheme);
  const backdrop =
    !background && !room && !front?.background && chosen && chosen.backdrop !== "none"
      ? chosen
      : undefined;
  const page = PAGE_OF[shown];
  const ownCard = useCardSize(
    design,
    view === "study" ? "study" : view === "today" && !viewer ? "welcome" : null,
  );
  const look = page
    ? lookOf(design, page, route.looks, {
        study: layouts?.appearance?.ignoreCard ? undefined : cards[design],
      })
    : undefined;
  const themed = OWN[design as keyof typeof OWN] as
    | (Omit<ThemePages, "Library"> & { look: string })
    | undefined;
  const layout = front?.layout ?? layouts?.layout?.id;
  const trying = view === "study" && !viewer && mayStudy(viewer, courseById(state, route.course));
  const pages = useMemo<ThemePages>(() => {
    // Topics share the Library navigation, but their frame is chosen independently.
    if (layout === "painted" && (layouts?.slot === "topic" || layouts?.slot === "account"))
      return SHARED;
    // Charcoal's and Olive's first pages, where they are picked or nothing is shared
    const whole =
      !viewer && page === "today"
        ? layout === themed?.look
        : (!viewer && !trying) || !page || page === "library" || look === themed?.look;
    return themed && whole ? { ...SHARED, ...themed } : SHARED;
  }, [themed, page, look, viewer, layout, layouts?.slot, trying]);
  return {
    design,
    view,
    place,
    page,
    look,
    pages,
    layouts,
    front,
    room,
    background,
    ground,
    scheme,
    backdrop,
    chosen,
    fonts: picked.fonts,
    card: layouts?.studyPreview?.size ?? ownCard,
  };
}
export type PageDress = ReturnType<typeof usePageDress>;
