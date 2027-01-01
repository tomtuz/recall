import { howMany } from "../howMany.ts";
import { href } from "../route.ts";
import { toStudy } from "../themes/decks.ts";
import styles from "./CharcoalSlipcase.module.css";
import { PROMOTED } from "./PromotedMark.tsx";

const CLOTHS = ["olive", "sand", "terracotta", "slate", "plum"];

function Emblem({ variant }: { variant: number }) {
  switch (variant % 5) {
    case 0:
      return (
        <svg className={styles.emblem} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M32 6L56 32L32 58L8 32Z" stroke="currentColor" strokeWidth="1.2" />
          <path
            d="M32 11L51 32L32 53L13 32Z"
            stroke="currentColor"
            strokeWidth="0.7"
            opacity="0.65"
          />
          <rect x="20" y="20" width="24" height="24" stroke="currentColor" strokeWidth="1.15" />
          <path
            d="M23 24H41M24 26V38M29 26V38M35 26V38M40 26V38M22 38H42M20 41H44"
            stroke="currentColor"
            strokeWidth="1.1"
          />
        </svg>
      );
    case 1:
      return (
        <svg className={styles.emblem} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path
            d="M32 6L56 32L32 58L8 32Z"
            stroke="currentColor"
            strokeWidth="1.1"
            opacity="0.82"
          />
          <rect x="16" y="16" width="32" height="32" stroke="currentColor" strokeWidth="1.15" />
          <rect x="24" y="24" width="16" height="16" stroke="currentColor" strokeWidth="1.15" />
          <rect x="29" y="29" width="6" height="6" stroke="currentColor" strokeWidth="1" />
          <path d="M32 6V24M32 40V58M6 32H24M40 32H58" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      );
    case 2:
      return (
        <svg className={styles.emblem} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="22" stroke="currentColor" strokeWidth="1.25" />
          <circle
            cx="32"
            cy="32"
            r="16.5"
            stroke="currentColor"
            strokeWidth="1.15"
            strokeDasharray="24 5 18 6"
          />
          <circle
            cx="32"
            cy="32"
            r="11"
            stroke="currentColor"
            strokeWidth="1.15"
            strokeDasharray="16 5 12 4"
          />
          <circle cx="32" cy="32" r="5.5" stroke="currentColor" strokeWidth="1.15" />
          <path
            d="M32 10V15.5M54 32H48.5M32 54V48.5M10 32H15.5"
            stroke="currentColor"
            strokeWidth="1.1"
          />
        </svg>
      );
    case 3:
      return (
        <svg className={styles.emblem} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="17" stroke="currentColor" strokeWidth="1.1" opacity="0.85" />
          <circle cx="32" cy="32" r="11" stroke="currentColor" strokeWidth="0.8" opacity="0.6" />
          <path
            d="M32 5L35.8 27.2L59 32L35.8 36.8L32 59L28.2 36.8L5 32L28.2 27.2Z"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <path d="M15 15L49 49M49 15L15 49" stroke="currentColor" strokeWidth="1" opacity="0.85" />
          <circle cx="32" cy="32" r="2.2" fill="currentColor" />
        </svg>
      );
    default:
      return (
        <svg className={styles.emblem} viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path
            d="M32 7C41 16 47 26 47 36C47 46 40 54 32 57C24 54 17 46 17 36C17 26 23 16 32 7Z"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <path
            d="M32 12V55M32 23L42 17M32 29L21 23M32 36L43 30M32 42L21 36M32 49L40 44"
            stroke="currentColor"
            strokeWidth="1.05"
          />
        </svg>
      );
  }
}

type CharcoalSlipcaseProps = {
  course: {
    id: number | string;
    title: string;
    icon?: string | null;
    cover?: string | null;
    promoted?: boolean;
  };
  stats: {
    cardCount?: number;
    due?: number | null;
    newCount?: number | null;
    topicCount?: number;
    learning?: number | null;
    review?: number | null;
  };
  index?: number;
};

/** Tactile linen-weave 3D archival slipcase book for the Charcoal theme: five dyed bookcloths,
 *  spine hinge crease, inset gold-foil hairline frame, protruding striated ivory page block,
 *  and under-book progress rail. Always opens the deck. */
export default function CharcoalSlipcase({ course, stats, index = 0 }: CharcoalSlipcaseProps) {
  const cloth = CLOTHS[index % CLOTHS.length];
  const own = stats.due != null;
  const due = toStudy(stats);
  const total = stats.cardCount ?? 0;
  const mastered = Math.max(0, total - due);
  const pct = total > 0 ? Math.max(8, Math.round((mastered / total) * 100)) : 0;

  return (
    <a
      className={styles.wrap}
      href={href("course", { course: course.id })}
      aria-label={`${course.title}${course.promoted ? `, ${PROMOTED}` : ""}: ${howMany(total, "card")}${own ? `, ${due} due` : ""}`}
    >
      <div className={styles.book} data-cloth={cloth}>
        <span className={styles.backLip} aria-hidden="true" />
        <span className={styles.pages} aria-hidden="true" />
        <div className={styles.cover}>
          <span className={styles.hinge} aria-hidden="true" />
          <div className={styles.frame}>
            <span className={styles.title}>{course.title}</span>
            <Emblem variant={index} />
            <span className={styles.meta}>
              {course.promoted && `${PROMOTED} · `}
              {total} {total === 1 ? "card" : "cards"}
              {own && ` · ${due} due`}
            </span>
          </div>
        </div>
      </div>
      {own && (
        <div className={styles.rail} aria-hidden="true">
          <span className={styles.fill} style={{ width: `${pct}%` }} />
        </div>
      )}
    </a>
  );
}
