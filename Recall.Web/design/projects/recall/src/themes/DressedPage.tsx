import type { ReactNode } from "react";
import RecallBackdrop from "../components/RecallBackdrop.tsx";
import Room from "../components/Room.tsx";
import RecallTheme from "../SiteTheme.tsx";
import { LayoutContext } from "./layouts.ts";
import { lookClass } from "./look.ts";
import styles from "./ThemesPage.module.css";
import type { PageDress } from "./usePageDress.ts";

// pages with little or nothing written on the wall itself
export const PLAIN_WALL = new Set(["study", "study-ask", "add"]);

/** The frame of a page in what it wears (usePageDress): its colours, letters and wall. */
export default function DressedPage({
  dress,
  className = "",
  children,
}: {
  dress: PageDress;
  className?: string;
  children?: ReactNode;
}) {
  const { design, room, backdrop, chosen, layouts, view } = dress;
  return (
    <LayoutContext value={layouts}>
      <RecallTheme
        theme={dress.scheme}
        appearance={layouts?.appearance}
        dark={chosen?.theme === "forest" ? "forest" : undefined}
        palette={chosen?.palette}
        className={`${lookClass(design)} ${styles.page} ${backdrop ? styles.backed : ""} ${className}`}
        design={design}
        fonts={dress.fonts}
        ground={dress.ground}
        groundPage={dress.place}
        room={room}
        card={dress.card}
      >
        {room && <Room room={room} shade={PLAIN_WALL.has(view) ? undefined : "reading"} />}
        {backdrop && <RecallBackdrop scene={backdrop.backdrop} strength={backdrop.artStrength} />}
        {children}
      </RecallTheme>
    </LayoutContext>
  );
}
