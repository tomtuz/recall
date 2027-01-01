import { useId } from "react";
import ArchBay, { type ArchBayProps } from "./ArchBay.tsx";
import styles from "./Colonnade.module.css";

function EndPillar({ side }: { side: "left" | "right" }) {
  const uid = useId();
  const stoneId = `${uid}-stone`;
  const sillId = `${uid}-sill`;
  return (
    <svg
      className={styles.endPillar}
      data-side={side}
      viewBox="0 0 58 1041"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={stoneId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--arch-hi)" />
          <stop offset="55%" stopColor="var(--arch-mid)" />
          <stop offset="100%" stopColor="var(--arch-lo)" />
        </linearGradient>
        <linearGradient id={sillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--arch-hi)" />
          <stop offset="55%" stopColor="var(--arch-mid)" />
          <stop offset="100%" stopColor="var(--arch-deep)" />
        </linearGradient>
      </defs>
      {/* Moulded capital cap */}
      <g fill={`url(#${sillId})`} stroke="var(--arch-line)" strokeWidth="1.35">
        <polygon points="2,264 58,264 58,280 8,280" />
        <polygon points="8,280 58,280 58,295 12,295" />
        <rect x="12" y="295" width="46" height="11" />
      </g>
      {/* Fluted pilaster shaft */}
      <rect
        x="14"
        y="306"
        width="44"
        height="428"
        fill={`url(#${stoneId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.4"
      />
      <line
        x1="28"
        y1="316"
        x2="28"
        y2="724"
        stroke="var(--arch-line)"
        strokeWidth="1"
        strokeOpacity="0.34"
      />
      <line
        x1="46"
        y1="316"
        x2="46"
        y2="724"
        stroke="var(--arch-line)"
        strokeWidth="1"
        strokeOpacity="0.34"
      />
      {/* Base, sill, pedestal & foot moulding */}
      <polygon
        points="10,734 58,734 58,752 4,752"
        fill={`url(#${sillId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.3"
      />
      <rect
        x="4"
        y="752"
        width="54"
        height="24"
        fill={`url(#${sillId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.35"
      />
      <rect
        x="12"
        y="776"
        width="46"
        height="220"
        fill={`url(#${stoneId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.3"
      />
      <rect
        x="22"
        y="804"
        width="26"
        height="164"
        stroke="var(--arch-line)"
        strokeWidth="1.05"
        strokeOpacity="0.45"
      />
      <rect
        x="4"
        y="996"
        width="54"
        height="14"
        fill={`url(#${sillId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.25"
      />
      <rect
        x="2"
        y="1010"
        width="56"
        height="31"
        fill="var(--arch-lo)"
        stroke="var(--arch-line)"
        strokeWidth="1.4"
      />
    </svg>
  );
}

/** Courses side by side as one colonnade, whole at both ends, on a strip of terracotta floor that
 *  runs out into the page. It takes the largest size that fits the window. */
export default function Colonnade({ decks }: { decks: ArchBayProps[] }) {
  const style: React.CSSProperties & { "--courses": number } = { "--courses": decks.length };
  return (
    <div className={styles.colonnade} style={style}>
      <div className={styles.bays}>
        <EndPillar side="left" />
        {decks.map((deck) => (
          <ArchBay key={deck.course.id} {...deck} />
        ))}
        <EndPillar side="right" />
      </div>
    </div>
  );
}
