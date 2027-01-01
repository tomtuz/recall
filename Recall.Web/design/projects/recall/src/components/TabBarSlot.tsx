import type { Ref } from "react";
import styles from "./TabBar.module.css";

type TabBarSlotProps = { ref?: Ref<HTMLDivElement>; cardView?: boolean };

/** The place on top of a phone's bottom row where a page's own tools stand (ThumbRow). */
export default function TabBarSlot({ ref, cardView = false }: TabBarSlotProps) {
  return (
    <div data-swipe-window="tools">
      <div
        ref={ref}
        className={styles.slot}
        data-thumb-slot=""
        data-card-view={cardView || undefined}
      />
    </div>
  );
}
