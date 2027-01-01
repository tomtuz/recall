import { useState } from "react";
import { href } from "../route.ts";
import { useLayouts } from "../themes/layouts.ts";
import { isActiveTheme } from "../themes/themes.ts";
import Button from "./Button.tsx";
import styles from "./DeckBar.module.css";
import IconButton from "./IconButton.tsx";
import {
  IconArrowRight,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconInfo,
  IconMore,
  IconPlus,
  IconSearch,
  IconSliders,
} from "./Icons.tsx";
import Menu, { type MenuItem } from "./Menu.tsx";

/** The styles an opened deck's window wears on a phone: `window` for the Dialog, `title`, `name`,
 *  `counts` and `cover` for its head, `tools` for what this bar replaces, `find` for its search. */
export { default as deckPhone } from "./DeckBar.module.css";

type DeckBarProps = {
  course: { id: number | string };
  toStudy?: number;
  owned?: boolean;
  menu?: MenuItem[];
  searching?: boolean;
  onSearch?: () => void;
  onCopy?: () => void;
  onClose?: () => void;
  preview?: boolean;
};

const EMPTY_MENU: MenuItem[] = [];

/** An opened deck's foot on a phone: everything done with the deck on one line under the thumb, so
 *  the cards have the rest. toStudy: how many are due or new. menu: the rarer things.
 *  onSearch opens and closes the search over the list. preview: also drawn off a phone. */
export default function DeckBar({
  course,
  toStudy = 0,
  owned,
  menu = EMPTY_MENU,
  searching = false,
  onSearch,
  onCopy,
  onClose,
  preview,
}: DeckBarProps) {
  const add = href("add", { course: course.id });
  const base = useLayouts()?.base ?? "night";
  const centered = owned && isActiveTheme(base);
  const [level, setLevel] = useState<"main" | "filter" | "details">("main");
  const detailsAt = menu.findIndex((item) => item.deckGroup === "details");
  const filters = (detailsAt < 0 ? menu : menu.slice(0, detailsAt)).filter(
    (item) => !item.separator,
  );
  const details = (detailsAt < 0 ? [] : menu.slice(detailsAt)).filter(
    (item) => item.deckGroup !== "ai",
  );
  const ai = menu.find((item) => item.deckGroup === "ai");
  const centeredItems: MenuItem[] =
    level === "main"
      ? [
          { label: "Add card", icon: <IconPlus />, href: add },
          ...(ai ? [ai] : []),
          ...(filters.length
            ? [
                {
                  label: "Filter and sort",
                  icon: <IconSliders />,
                  after: <IconChevronRight />,
                  keepOpen: true,
                  onSelect: () => setLevel("filter"),
                },
              ]
            : []),
          ...(details.length
            ? [
                {
                  label: "Deck details",
                  icon: <IconInfo />,
                  after: <IconChevronRight />,
                  keepOpen: true,
                  onSelect: () => setLevel("details"),
                },
              ]
            : []),
        ]
      : [
          {
            label: "Back to list actions",
            icon: <IconChevronLeft />,
            keepOpen: true,
            onSelect: () => setLevel("main"),
          },
          { separator: true },
          ...(level === "filter" ? filters : details),
        ];
  return (
    <div
      className={styles.bar}
      data-preview={preview || undefined}
      data-centered={centered || undefined}
    >
      <IconButton label="Close the deck" icon={<IconClose />} onClick={onClose} />
      <IconButton
        label="Search this deck"
        icon={<IconSearch />}
        aria-expanded={searching}
        onClick={onSearch}
      />
      <div className={styles.pull}>
        <Menu
          label="List actions"
          trigger={centered ? <IconPlus /> : <IconChevronDown />}
          triggerClassName={styles.handle}
          preferAbove={centered}
          onOpen={() => setLevel("main")}
          items={
            centered
              ? centeredItems
              : [
                  ...(owned ? [{ label: "Add card", icon: <IconPlus />, href: add }] : []),
                  {
                    label: searching ? "Close search" : "Search",
                    icon: <IconSearch />,
                    onSelect: onSearch,
                  },
                  { label: "Close list", icon: <IconClose />, onSelect: onClose },
                ]
          }
        />
      </div>
      {!centered && menu.length > 0 && (
        <Menu label="More" trigger={<IconMore />} align="start" items={menu} />
      )}
      {!centered && owned && (
        <Button
          variant="ghost"
          className={styles.add}
          icon={<IconPlus />}
          href={add}
          aria-label="New card"
          title="New card"
        />
      )}
      {owned
        ? toStudy > 0 && (
            <Button
              variant="strong"
              className={styles.main}
              href={href("study", { course: course.id })}
              iconEnd={<IconArrowRight />}
            >
              Study
            </Button>
          )
        : onCopy && (
            <Button variant="strong" className={styles.main} onClick={onCopy}>
              Copy this deck
            </Button>
          )}
    </div>
  );
}
