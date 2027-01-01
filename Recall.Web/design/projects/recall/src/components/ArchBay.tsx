import { useId } from "react";
import type { Course } from "../cardProtocol.ts";
import { coverSrc, coverSrcSet, sceneFor } from "../covers.ts";
import { href } from "../route.ts";
import sizedPicture from "../sizedPicture.ts";
import { toStudy } from "../themes/decks.ts";
import styles from "./ArchBay.module.css";

export type ArchBayProps = {
  course: Course;
  stats: { due?: number | null; newCount?: number | null };
};

/** Crisp scalable limestone/sandstone classical arch frame (506x1041) matching the exact bay
 *  geometry, with theme-tinted stone gradients, moulded capitals, voussoir joints, and plinth. */
function ArchFrame() {
  const uid = useId();
  const stoneId = `${uid}-stone`;
  const archId = `${uid}-arch`;
  const plinthId = `${uid}-plinth`;
  const sillId = `${uid}-sill`;
  const soffitId = `${uid}-soffit`;

  return (
    <svg
      className={styles.stone}
      viewBox="0 0 506 1041"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={stoneId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--arch-hi)" />
          <stop offset="52%" stopColor="var(--arch-mid)" />
          <stop offset="100%" stopColor="var(--arch-lo)" />
        </linearGradient>
        <linearGradient id={archId} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor="var(--arch-hi)" />
          <stop offset="48%" stopColor="var(--arch-mid)" />
          <stop offset="100%" stopColor="var(--arch-lo)" />
        </linearGradient>
        <linearGradient id={plinthId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--arch-mid)" />
          <stop offset="16%" stopColor="var(--arch-hi)" />
          <stop offset="86%" stopColor="var(--arch-mid)" />
          <stop offset="100%" stopColor="var(--arch-lo)" />
        </linearGradient>
        <linearGradient id={sillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--arch-hi)" />
          <stop offset="55%" stopColor="var(--arch-mid)" />
          <stop offset="100%" stopColor="var(--arch-deep)" />
        </linearGradient>
        <linearGradient id={soffitId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--arch-deep)" stopOpacity="0.62" />
          <stop offset="100%" stopColor="var(--arch-deep)" stopOpacity="0.12" />
        </linearGradient>
      </defs>

      {/* Outer semicircular stone archivolt (cutout opening starts at inner r=213) */}
      <path
        d="M 0 264 A 253 253 0 0 1 506 264 L 466 264 A 213 213 0 0 0 40 264 Z"
        fill={`url(#${archId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.5"
      />
      {/* Recessed inner soffit bevel & stepped arch rings */}
      <path
        d="M 40 264 A 213 213 0 0 1 466 264 L 455 264 A 202 202 0 0 0 51 264 Z"
        fill={`url(#${soffitId})`}
      />
      <path
        d="M 14 264 A 239 239 0 0 1 492 264"
        stroke="var(--arch-line)"
        strokeWidth="1.15"
        strokeOpacity="0.58"
      />
      <path
        d="M 27 264 A 226 226 0 0 1 479 264"
        stroke="var(--arch-hi)"
        strokeWidth="1.2"
        strokeOpacity="0.72"
      />
      {/* Subtle classical voussoir joints */}
      <g stroke="var(--arch-line)" strokeWidth="1.15" strokeOpacity="0.45">
        <line x1="253" y1="11" x2="253" y2="51" />
        <line x1="132" y1="41" x2="152" y2="76" />
        <line x1="374" y1="41" x2="354" y2="76" />
        <line x1="42" y1="130" x2="77" y2="150" />
        <line x1="464" y1="130" x2="429" y2="150" />
      </g>

      {/* Left & right fluted pilaster shafts */}
      <rect
        x="0"
        y="306"
        width="44"
        height="428"
        fill={`url(#${stoneId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.4"
      />
      <rect
        x="462"
        y="306"
        width="44"
        height="428"
        fill={`url(#${stoneId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.4"
      />
      <g stroke="var(--arch-line)" strokeWidth="1" strokeOpacity="0.34">
        <line x1="13" y1="316" x2="13" y2="724" />
        <line x1="32" y1="316" x2="32" y2="724" />
        <line x1="474" y1="316" x2="474" y2="724" />
        <line x1="493" y1="316" x2="493" y2="724" />
      </g>

      {/* Stepped moulded capitals */}
      <g fill={`url(#${sillId})`} stroke="var(--arch-line)" strokeWidth="1.35">
        <polygon points="0,264 56,264 50,280 0,280" />
        <polygon points="0,280 50,280 46,295 0,295" />
        <rect x="0" y="295" width="46" height="11" />
        <polygon points="506,264 450,264 456,280 506,280" />
        <polygon points="506,280 456,280 460,295 506,295" />
        <rect x="460" y="295" width="46" height="11" />
      </g>

      {/* Pilaster bases */}
      <g fill={`url(#${sillId})`} stroke="var(--arch-line)" strokeWidth="1.3">
        <polygon points="0,734 48,734 54,752 0,752" />
        <polygon points="506,734 458,734 452,752 506,752" />
      </g>

      {/* Lower plinth wall + projecting stone sill */}
      <rect
        x="0"
        y="752"
        width="506"
        height="289"
        fill={`url(#${plinthId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.5"
      />
      {/* Top projecting sill & underside cast shadow */}
      <rect
        x="0"
        y="752"
        width="506"
        height="24"
        fill={`url(#${sillId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.35"
      />
      <rect x="46" y="776" width="414" height="8" fill="var(--arch-deep)" opacity="0.26" />

      {/* Left & right pedestal piers */}
      <rect
        x="0"
        y="776"
        width="46"
        height="220"
        fill={`url(#${stoneId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.3"
      />
      <rect
        x="460"
        y="776"
        width="46"
        height="220"
        fill={`url(#${stoneId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.3"
      />
      <rect
        x="8"
        y="804"
        width="26"
        height="164"
        stroke="var(--arch-line)"
        strokeWidth="1.05"
        strokeOpacity="0.45"
      />
      <rect
        x="472"
        y="804"
        width="26"
        height="164"
        stroke="var(--arch-line)"
        strokeWidth="1.05"
        strokeOpacity="0.45"
      />

      {/* Recessed central stone plaque frame for course title */}
      <rect
        x="58"
        y="792"
        width="390"
        height="192"
        rx="2"
        fill="var(--arch-hi)"
        fillOpacity="0.48"
        stroke="var(--arch-line)"
        strokeWidth="1.2"
        strokeOpacity="0.52"
      />
      <rect
        x="66"
        y="800"
        width="374"
        height="176"
        rx="1"
        stroke="var(--arch-hi)"
        strokeWidth="1.15"
        strokeOpacity="0.8"
      />

      {/* Continuous moulded stone base */}
      <rect
        x="0"
        y="996"
        width="506"
        height="14"
        fill={`url(#${sillId})`}
        stroke="var(--arch-line)"
        strokeWidth="1.25"
      />
      <rect
        x="0"
        y="1010"
        width="506"
        height="31"
        fill="var(--arch-lo)"
        stroke="var(--arch-line)"
        strokeWidth="1.4"
      />
    </svg>
  );
}

/** A course as one bay of a colonnade: its landscape through the arch, its name and what is due
 *  on the stone below. The whole bay opens the course. Bays stand side by side without a gap. */
export default function ArchBay({ course, stats }: ArchBayProps) {
  const count = toStudy(stats);
  const scene = sceneFor(course);
  return (
    <a className={styles.bay} href={href("course", { course: course.id })}>
      <span className={styles.view}>
        <img
          data-scene={scene}
          ref={sizedPicture(coverSrc(scene), coverSrcSet(scene), "(max-width: 48rem) 42vw, 23rem")}
          alt=""
          loading="lazy"
          decoding="async"
        />
      </span>
      <ArchFrame />
      <span className={styles.plinth}>
        <span className={styles.name}>{course.title}</span>
        <span className={styles.due}>
          {count ? `${count} due` : "Done for today"}
          <span className={styles.open} aria-hidden="true">
            Open
          </span>
        </span>
      </span>
    </a>
  );
}
