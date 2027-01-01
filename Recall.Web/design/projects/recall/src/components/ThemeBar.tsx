import { memo, type ReactNode, useRef } from "react";
import { href } from "../route.ts";
import { headerPages, litPage } from "../swipePages.ts";
import AccountPlace from "./AccountPlace.tsx";
import Avatar from "./Avatar.tsx";
import Button from "./Button.tsx";
import {
  IconChevronRight,
  IconLibrary,
  IconLogout,
  IconShield,
  IconStats,
  IconStudy,
  IconToday,
  IconUpload,
  IconUser,
} from "./Icons.tsx";
import Menu, { type MenuItem } from "./Menu.tsx";
import RecallLogo from "./RecallLogo.tsx";
import useSlide from "./slide.ts";
import styles from "./ThemeBar.module.css";

const ICONS: Record<string, typeof IconToday> = {
  today: IconToday,
  library: IconLibrary,
  study: IconStudy,
  stats: IconStats,
};

type ThemeBarProps = {
  user?: { id?: string | number; name: string; icon?: string | null } | null;
  current?: string;
  crumbs?: { course: string; href: string; topic: string; topics: MenuItem[] } | null;
  split?: boolean | "end" | "middle";
  float?: "pill" | "island";
  onLogin?: () => void;
  onLogout?: () => void;
  onProfile?: () => void;
  onImport?: () => void;
  onSecurity?: () => void;
  tools?: ReactNode;
  /** nobody knows yet who is here: the account keeps an empty place */
  waiting?: boolean;
};

/** The painted themes' header: owl and name, three destinations, the account. The destinations
 *  keep their place on every page; a card being written (`crumbs`) says beside the name where it goes.
 *  `split`: the first column is a panel's top, for a page whose panel runs up to the edge;
 *  "end": the bar leaves the last column to a painting that does; "middle": the name stands in the
 *  middle and the page's own painting goes on behind the bar.
 *  `float`: nothing behind it but the page; pill (the destinations and the account on islands of
 *  their own) · island (the whole bar is one). */
function ThemeBarInner({
  user,
  current: open,
  crumbs,
  split = false,
  float = undefined,
  onLogin,
  onLogout,
  onProfile,
  onImport,
  onSecurity,
  tools,
  waiting = false,
}: ThemeBarProps) {
  const links = useRef<HTMLElement | null>(null);
  const current = litPage(open, user);
  useSlide(links, "themebar", current);
  return (
    <header
      data-visit-part="header"
      className={styles.bar}
      data-split={(split === true && !float) || undefined}
      data-short={split === "end" || undefined}
      data-middle={(split === "middle" && !float) || undefined}
      data-float={float}
    >
      <RecallLogo
        className={styles.brand}
        href={href("today")}
        markClass={styles.owl}
        wordClass={styles.word}
      />
      <nav ref={links} className={styles.nav} aria-label="Main">
        {headerPages(user).map(({ id, name }) => {
          const Icon = ICONS[id];
          return (
            <a
              key={id}
              data-slide={id}
              href={href(id)}
              aria-current={current === id ? "page" : undefined}
            >
              {Icon && <Icon size={17} />}
              {name}
            </a>
          );
        })}
      </nav>
      {crumbs && (
        <div className={styles.crumbs}>
          <a href={crumbs.href}>{crumbs.course}</a>
          <IconChevronRight size={14} />
          <Menu label="Topic" trigger={crumbs.topic} items={crumbs.topics} align="start" />
        </div>
      )}
      <div className={styles.end}>
        {tools}
        {waiting ? (
          <AccountPlace />
        ) : user ? (
          <Menu
            label={`Account: ${user.name}`}
            trigger={
              <>
                <span className={styles.name}>{user.name.split(" ")[0]}</span>
                <Avatar name={user.name} seed={user.id} icon={user.icon} />
              </>
            }
            items={[
              {
                label: "Profile",
                icon: <IconUser />,
                ...(onProfile
                  ? { onSelect: onProfile, haspopup: "dialog" as const }
                  : { href: href("profile") }),
              },
              {
                label: "Security",
                icon: <IconShield />,
                ...(onSecurity
                  ? { onSelect: onSecurity, haspopup: "dialog" as const }
                  : { href: href("security") }),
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
          <Button variant="strong" size="sm" aria-haspopup="dialog" onClick={onLogin}>
            Log in
          </Button>
        )}
      </div>
    </header>
  );
}

const ThemeBar = memo(ThemeBarInner);
export default ThemeBar;
