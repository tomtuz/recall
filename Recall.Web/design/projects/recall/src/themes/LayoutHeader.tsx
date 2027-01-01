import type { ComponentProps, ComponentType } from "react";
import { type AppHealth, whoIsHere } from "../appHealth.ts";
import AppBar from "../components/AppBar.tsx";
import FoldingBar from "../components/FoldingBar.tsx";
import IconButton from "../components/IconButton.tsx";
import { IconCog } from "../components/Icons.tsx";
import MentorSlot from "../components/MentorSlot.tsx";
import Menu from "../components/Menu.tsx";
import ThemeBar from "../components/ThemeBar.tsx";
import { useSwipeNav } from "../phoneNav.ts";
import { href } from "../route.ts";
import type useRecallApp from "../useRecallApp.ts";
import { useFrontAppearance } from "./frontAppearance.ts";
import { useLayouts } from "./layouts.ts";
import { lookClass } from "./look.ts";
import { OWN } from "./own.ts";
import { isNightGround } from "./pageBackgrounds.ts";
import { THEMES } from "./themes.ts";

type Props = {
  app: Pick<
    ReturnType<typeof useRecallApp>["app"],
    "viewer" | "openAuth" | "logout" | "openProfile" | "openImport" | "newCourse"
  > &
    AppHealth & { ready?: boolean };
  current?: string;
  due: number;
  onSettings: () => void;
  onSettingsIntent?: () => void;
  design: string;
  dark?: boolean;
  extra?: Pick<ComponentProps<typeof ThemeBar>, "crumbs" | "split"> & {
    onNewDeck?: () => void;
  };
};

const WORN: Record<string, string | undefined> = {
  bookcloth: "charcoal",
  cotton: "olive",
  books: "books",
};

/** Navigation and account actions have one owner. The active page supplies its own context. */
export default function LayoutHeader({
  app,
  current,
  due,
  onSettings,
  onSettingsIntent,
  design,
  dark,
  extra,
}: Props) {
  const layouts = useLayouts();
  const front = useFrontAppearance();
  const base = front?.design ?? layouts?.base ?? design;
  const borrowedHeader =
    front && base !== design && base !== "books"
      ? ({ olive: "cotton", charcoal: "bookcloth" }[base] ?? "painted")
      : undefined;
  const picked = front?.header ?? layouts?.header ?? borrowedHeader;
  const float = picked === "pill" || picked === "island" ? picked : undefined;
  const room = Boolean(front ? front.room || isNightGround(front.ground) : layouts?.choices.room);
  const night = room || (dark ?? THEMES[base]?.scheme === "dark");
  const painted = ["night", "wine", "day", "books"].includes(base) ? base : "day";
  const skin = float
    ? night
      ? "night"
      : painted
    : (WORN[picked ?? ""] ?? (picked === "painted" ? painted : design));
  // Charcoal's and Olive's first bars are kept for the mixer; every theme wears the shared one
  const chosen = front?.header ?? layouts?.choices.header;
  const Bar: ComponentType<ComponentProps<typeof ThemeBar>> =
    chosen === "bookcloth" || chosen === "cotton"
      ? (OWN[skin as keyof typeof OWN]?.Bar ?? ThemeBar)
      : ThemeBar;
  const shared = {
    ...whoIsHere(app),
    current,
    onLogin: () => app.openAuth("login"),
    onLogout: app.logout,
    onProfile: () => app.openProfile("profile"),
    onImport: app.openImport,
    onSecurity: () => app.openProfile("security"),
  };
  const below = useSwipeNav(); // the bottom row has the settings then; a folded bar keeps its own
  const tools = (
    <IconButton
      label="Settings"
      icon={<IconCog size={22} />}
      size="sm"
      aria-haspopup="dialog"
      onPointerEnter={onSettingsIntent}
      onFocus={onSettingsIntent}
      onClick={onSettings}
    />
  );
  // a page drawn as a sample has no mentor, and must not take the open page's
  const mentor = layouts?.sample ? null : <MentorSlot />;
  return (
    <FoldingBar
      tool={tools}
      skin={
        skin !== design && skin !== "books"
          ? { className: lookClass(skin), design: skin, theme: room ? "dark" : THEMES[skin].scheme }
          : undefined
      }
    >
      {picked === "books" ? (
        <AppBar
          {...shared}
          due={due}
          theme={front?.layout === "books" ? (dark ? "dark" : "light") : undefined}
          onTheme={front?.layout === "books" ? onSettings : undefined}
          onSettings={below ? undefined : onSettings}
          onRegister={() => app.openAuth("register")}
          links={{
            home: href("today"),
            today: href("today"),
            library: href("library"),
            study: href("study"),
            stats: href("stats"),
            profile: href("profile"),
            security: href("security"),
          }}
          contextTools={
            <>
              {mentor}
              {extra?.crumbs && <Menu label="Topic" trigger="Topic" items={extra.crumbs.topics} />}
            </>
          }
        />
      ) : (
        <Bar
          {...shared}
          tools={
            <>
              {mentor}
              {!below && tools}
            </>
          }
          onNewDeck={app.newCourse}
          float={float}
          {...extra}
        />
      )}
    </FoldingBar>
  );
}
