import type { ReactNode } from "react";
import cardStyles from "../components/CardTuning.module.css";
import LookedThrough from "../components/LookedThrough.tsx";
import RatingBar from "../components/RatingBar.tsx";
import SessionSummary from "../components/SessionSummary.tsx";
import ThemeRatings from "../components/ThemeRatings.tsx";
import type { StudyController } from "../useStudySession.ts";
import { useLayouts } from "./layouts.ts";
import { LOOK } from "./look.ts";
import { OLD_PARTS } from "./oldParts.ts";

// Scope the donor's paints locally. The card, room and controls can each use a different finish.
function scoped(id: string, content: ReactNode, className = "") {
  const skin =
    { bookcloth: "charcoal", cotton: "olive", painted: "day", dots: "night", hairline: "night" }[
      id
    ] ?? id;
  return (
    <div
      data-study-part={id}
      className={`${LOOK} ${className}`}
      data-design={skin}
      data-palette="books"
      data-theme={skin === "day" ? "light" : "dark"}
      data-dark="charcoal"
      style={{ background: "none", width: "100%", minWidth: 0 }}
    >
      {content}
    </div>
  );
}

type StudyRatingsProps = {
  session: StudyController;
  variant: string;
};

export function StudyRatings({ session, variant }: StudyRatingsProps) {
  const override = useLayouts()?.choices.ratings;
  const id = override ?? variant;
  const props = {
    previews: session.previews,
    pending: session.pending,
    onRate: session.rate,
    hidden: !session.revealed,
  };
  const Old = OLD_PARTS.ratings?.[id];
  const ratings =
    id === "books" ? (
      <RatingBar {...props} />
    ) : Old ? (
      <Old {...props} />
    ) : (
      <ThemeRatings {...props} look={id} />
    );
  if (!override) return ratings;
  return scoped(id, ratings, cardStyles.grades);
}

export function StudyResult({
  session,
  variant,
  back,
  label,
  className,
}: {
  session: StudyController;
  variant: string;
  back: string;
  label: string;
  className?: string;
}) {
  const override = useLayouts()?.choices.summary;
  if (session.only)
    return (
      <div className={className}>
        <LookedThrough count={session.total} back={back} label={label} onAgain={session.restart} />
      </div>
    );
  const id = override ?? variant;
  const props = {
    autoFocus: true,
    tally: session.tally,
    ...session.summary,
    backHref: back,
    backLabel: label,
    onAgain: session.restart,
  };
  const Old = OLD_PARTS.summaries?.[id];
  const content = Old ? (
    <Old {...props} className={override ? undefined : className} />
  ) : (
    <SessionSummary {...props} />
  );
  return override ? scoped(id, content, className) : content;
}
