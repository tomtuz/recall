import { href } from "../route.ts";
import { swipePages } from "../swipePages.ts";
import {
  IconCog,
  IconLibrary,
  IconMenu,
  IconStats,
  IconStudy,
  IconToday,
  IconUser,
} from "./Icons.tsx";
import Menu, { type MenuItem } from "./Menu.tsx";
import styles from "./TabMenu.module.css";
import { justTurned } from "./usePageSwipe.ts";

const ICONS: Record<string, React.ReactNode> = {
  today: <IconToday />,
  library: <IconLibrary />,
  study: <IconStudy />,
  stats: <IconStats />,
};

type TabMenuProps = {
  user?: unknown;
  /** the page that is open */
  current?: string;
  /** a page that has no place in the row: open, it lights the menu */
  hides?: string;
  onSettings?: () => void;
  onProfile?: () => void;
  onLogin?: () => void;
  preview?: boolean;
};

/** The last place in a phone's bottom row: three lines whose menu opens upwards over the thumb, with
 *  every page, the settings and the account. preview: the menu open, in place (the gallery). */
export default function TabMenu({
  user = undefined,
  current = "",
  hides = undefined,
  onSettings,
  onProfile = undefined,
  onLogin = undefined,
  preview = false,
}: TabMenuProps) {
  const lit = Boolean(hides) && current === hides;
  const items: MenuItem[] = [
    ...swipePages(user).map(({ id, name, view }) => ({
      label: name,
      icon: ICONS[id],
      href: href(view),
      current: current === id,
    })),
    { separator: true },
    { label: "Settings", icon: <IconCog />, haspopup: "dialog", onSelect: onSettings },
  ];
  if (user && onProfile)
    items.push({ label: "Profile", icon: <IconUser />, haspopup: "dialog", onSelect: onProfile });
  if (!user && onLogin)
    items.push({ label: "Log in", icon: <IconUser />, haspopup: "dialog", onSelect: onLogin });
  return (
    <div className={styles.cell} data-slide={hides} data-current={lit || undefined}>
      <Menu
        label="Menu"
        trigger={
          <span className={styles.face}>
            <IconMenu size={22} />
            Menu
          </span>
        }
        triggerClassName={styles.button}
        preferAbove
        stays={justTurned}
        preview={preview}
        items={items}
      />
    </div>
  );
}
