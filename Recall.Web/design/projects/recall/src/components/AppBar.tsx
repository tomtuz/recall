import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { headerPages, litPage } from "../swipePages.ts";
import AccountPlace from "./AccountPlace.tsx";
import styles from "./AppBar.module.css";
import Avatar from "./Avatar.tsx";
import Button from "./Button.tsx";
import IconButton from "./IconButton.tsx";
import {
  IconCog,
  IconExpand,
  IconForest,
  IconLibrary,
  IconLogout,
  IconMenu,
  IconMonitor,
  IconMoon,
  IconShield,
  IconShrink,
  IconStats,
  IconStudy,
  IconSun,
  IconToday,
  IconUpload,
  IconUser,
} from "./Icons.tsx";
import Menu, { type MenuItem } from "./Menu.tsx";
import RecallLogo from "./RecallLogo.tsx";
import Segmented from "./Segmented.tsx";
import useSlide from "./slide.ts";

const ICONS: Record<string, React.ReactNode> = {
  today: <IconToday />,
  library: <IconLibrary />,
  study: <IconStudy />,
  stats: <IconStats />,
};

type AppBarUser = { id?: number | string; name: string; icon?: string | null } | null;
type AppBarLinks = {
  home?: string;
  today?: string;
  library?: string;
  study?: string;
  stats?: string;
  profile?: string;
  security?: string;
  [key: string]: string | undefined;
};
type AppBarProps = {
  contextTools?: React.ReactNode;
  user?: AppBarUser;
  /** nobody knows yet who is here: the account keeps an empty place */
  waiting?: boolean;
  current?: string;
  due?: number;
  theme?: string;
  onTheme?: (theme: string) => void;
  links: AppBarLinks;
  onLogin?: () => void;
  onRegister?: () => void;
  onLogout?: () => void;
  onSettings?: () => void;
  onProfile?: () => void;
  onImport?: () => void;
  onSecurity?: () => void;
};

export const THEMES = [
  { value: "system", label: "Match system theme", icon: <IconMonitor /> },
  { value: "light", label: "Light theme", icon: <IconSun /> },
  { value: "dark", label: "Dark theme", icon: <IconMoon /> },
  { value: "forest", label: "Forest dark theme", icon: <IconForest /> },
];

/** App header: wordmark, three destinations, theme and account. A narrow window has a menu
 *  (destinations, theme, full screen) instead; a phone held upright has its pages at the bottom
 *  (TabBar) and only the logo, the settings and the account here.
 *  `links` builds hrefs so the bar stays router-agnostic. Study shows the due count. */
export default function AppBar({
  contextTools,
  user,
  waiting = false,
  current: open,
  due = 0,
  theme,
  onTheme,
  links,
  onLogin = undefined,
  onRegister = undefined,
  onLogout = undefined,
  onSettings = undefined,
  onProfile = undefined,
  onImport,
  onSecurity = undefined,
}: AppBarProps) {
  const current = litPage(open, user);
  const nav = headerPages(user).map(({ id, name }) => ({
    id,
    label: name,
    icon: ICONS[id],
    badge: id === "study" ? due : 0,
  }));
  const bar = useRef<HTMLElement | null>(null);
  useSlide(bar, "appbar", current);
  const canFull = typeof document !== "undefined" && Boolean(document.fullscreenEnabled);
  const [full, setFull] = useState(
    () => typeof document !== "undefined" && Boolean(document.fullscreenElement),
  );
  useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  // Full screen hides the browser's own bars (Android browsers); where it is missing, so is the item.
  const toggleFull = () =>
    (document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen({ navigationUI: "hide" })
    ).catch(() => {});
  const dueBadge = (n: number) => (
    <span className={styles.badge}>
      {n}
      <span className={styles.srOnly}> due</span>
    </span>
  );
  const menu: MenuItem[] = [
    ...nav.map((item) => ({
      label: item.label,
      icon: item.icon,
      href: links[item.id],
      current: current === item.id,
      after: item.badge > 0 ? dueBadge(item.badge) : null,
    })),
    { separator: true },
    onTheme && {
      group: "Theme",
      options: THEMES.map((t) => ({
        label: t.label,
        icon: t.icon,
        checked: theme === t.value,
        onSelect: () => onTheme(t.value),
      })),
    },
    onSettings && {
      label: "Settings",
      icon: <IconCog />,
      haspopup: "dialog" as const,
      onSelect: onSettings,
    },
    ...(canFull
      ? [
          { separator: true },
          {
            label: full ? "Leave full screen" : "Full screen",
            icon: full ? <IconShrink /> : <IconExpand />,
            onSelect: toggleFull,
          },
        ]
      : []),
  ].filter((item) => !!item);

  // Screens that fill the window (study) size themselves to the room under this sticky bar.
  // Hidden tabs may not receive observer frames, so they still need the immediate fallback.
  useLayoutEffect(() => {
    const el = bar.current;
    const host = el?.parentElement;
    if (!host) return undefined;
    const setHeight = (height: number) => {
      const value = `${Math.round(height)}px`;
      if (host.style.getPropertyValue("--rc-appbar-h") !== value)
        host.style.setProperty("--rc-appbar-h", value);
    };
    const measure = () => setHeight(el.offsetHeight);
    if (typeof ResizeObserver === "undefined") {
      measure();
      return undefined;
    }
    if (document.visibilityState !== "visible") measure();
    const observer = new ResizeObserver(([entry]) => {
      const box = entry.borderBoxSize;
      const height = (Array.isArray(box) ? box[0] : box)?.blockSize;
      if (Number.isFinite(height)) setHeight(height);
      else measure();
    });
    observer.observe(el, { box: "border-box" });
    return () => observer.disconnect();
  }, []);

  return (
    <header className={styles.bar} ref={bar}>
      <div className={styles.inner}>
        <div className={styles.siteMenu}>
          <Menu label="Menu" align="start" trigger={<IconMenu />} items={menu} />
        </div>
        <RecallLogo
          className={styles.brand}
          href={links.home ?? ""}
          markClass={styles.owl}
          wordClass={styles.wordmark}
        />
        <nav className={styles.nav} aria-label="Main">
          <ul className={styles.links}>
            {nav.map((item) => (
              <li key={item.id}>
                <a
                  className={styles.link}
                  href={links[item.id]}
                  data-slide={item.id}
                  aria-current={current === item.id ? "page" : undefined}
                >
                  <span className={styles.icon}>{item.icon}</span>
                  <span>{item.label}</span>
                  {item.badge > 0 && dueBadge(item.badge)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className={styles.tools}>
          {contextTools}
          {onTheme && (
            <span className={styles.themes}>
              <Segmented
                label="Colour theme"
                iconOnly
                size="sm"
                options={THEMES}
                value={theme ?? ""}
                onChange={onTheme}
              />
            </span>
          )}
          {onSettings && (
            <IconButton
              label="Settings"
              icon={<IconCog size={22} />}
              size="sm"
              aria-haspopup="dialog"
              onClick={onSettings}
            />
          )}
          {waiting ? (
            <AccountPlace />
          ) : user ? (
            <Menu
              label={`Account: ${user.name}`}
              trigger={
                <>
                  <Avatar name={user.name} seed={user.id} icon={user.icon} />
                  <span className={styles.name}>{user.name.split(" ")[0]}</span>
                </>
              }
              items={[
                {
                  label: "Profile",
                  icon: <IconUser />,
                  ...(onProfile
                    ? { onSelect: onProfile, haspopup: "dialog" as const }
                    : { href: links.profile }),
                },
                {
                  label: "Security",
                  icon: <IconShield />,
                  ...(onSecurity
                    ? { onSelect: onSecurity, haspopup: "dialog" as const }
                    : { href: links.security }),
                },
                ...(onImport
                  ? [
                      {
                        label: "Import",
                        icon: <IconUpload />,
                        haspopup: "dialog" as const,
                        onSelect: onImport,
                      },
                    ]
                  : []),
                { label: "Log out", icon: <IconLogout />, onSelect: onLogout },
              ]}
            />
          ) : (
            <>
              <Button variant="ghost" size="sm" aria-haspopup="dialog" onClick={onLogin}>
                Log in
              </Button>
              <span className={styles.signup}>
                <Button variant="strong" size="sm" aria-haspopup="dialog" onClick={onRegister}>
                  Sign up
                </Button>
              </span>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
