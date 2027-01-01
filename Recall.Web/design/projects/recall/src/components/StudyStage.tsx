import { type ReactNode, useEffect, useRef } from "react";
import { cardTuneAttrs, useCardTune } from "../cardTune.ts";
import { href } from "../route.ts";
import { isShortPrompt } from "../shortPrompt.ts";
import { faceFor, useStudyFace } from "../themes/cardFaces.ts";
import { useLayouts } from "../themes/layouts.ts";
import CardSlots from "./CardSlots.tsx";
import cardStyles from "./CardTuning.module.css";
import DeckSize from "./DeckSize.tsx";
import LookNote from "./LookNote.tsx";
import RatedNote from "./RatedNote.tsx";
import StudyCard from "./StudyCard.tsx";
import StudyFoot from "./StudyFoot.tsx";
import styles from "./StudyStage.module.css";
import SwipeAway from "./SwipeAway.tsx";

/** One card of the session: the one shown, or one beside it that waits unseen. */
export type StudyPlace = {
  card: { id: string | number; question: string; answer: string; hint?: string };
  cardCourse?: {
    id: string | number;
    title?: string;
    cover?: string | null;
    icon?: string | null;
    copiedFromId?: string | number | null;
  } | null;
  topic?: { title?: string } | null;
  position: number;
  revealed?: boolean;
};

type StudyStageProps = {
  session: StudyPlace & {
    before?: StudyPlace | null;
    after?: StudyPlace | null;
    total: number;
    cards?: StudyPlace["card"][];
    revealed: boolean;
    pending?: string | null;
    reveal: () => void;
    hide?: () => void;
    skip: () => void;
    back?: (() => void) | null;
    given?: string;
    /** the deck is only looked through: no ratings */
    only?: boolean;
    motion?: { align?: string };
    course?: { id: string | number } | null;
  };
  ratings?: ReactNode;
  children?: (at: StudyPlace) => ReactNode;
  design?: string;
  /** the paper `children` draw on: all cards of the session then share one size */
  paper?: { body?: string; frame?: string };
};

type FaceProps = Pick<StudyStageProps, "session" | "design" | "children"> & {
  at: StudyPlace;
  onReveal: () => void;
};

/** The card in the face chosen for its deck, or else as the theme draws it (`children`). */
function Face({ at, session, design, onReveal, children }: FaceProps) {
  const face = useFaceOf(design, at.cardCourse);
  if (!face) return children?.(at);
  const { Card, scope, props, selection } = face;
  return (
    <div
      {...scope}
      style={{ background: "none" }}
      className={[styles.face, scope?.className].filter(Boolean).join(" ")}
      data-face={selection}
    >
      <Card
        // the others keep their paper for the next card and tell the words apart themselves
        key={Card === StudyCard ? at.card.id : "paper"}
        card={at.card}
        topic={at.topic?.title}
        course={at.cardCourse ?? undefined}
        position={at.position}
        total={session.total}
        fit
        preview
        revealed={at.revealed ?? false}
        onReveal={onReveal}
        onHide={session.hide}
        {...props}
      />
    </div>
  );
}

function useFaceOf(design: string | undefined, course: StudyPlace["cardCourse"]) {
  const selection = useStudyFace(design, course);
  if (!design || typeof selection !== "string" || selection === "original") return null;
  return { ...faceFor(selection, design, course), selection };
}

/** Books also uses this on its original Study screen, which has its own swipe track. */
export function useStudyTuning(design?: string) {
  const saved = useCardTune(design);
  const preview = useLayouts()?.studyPreview;
  const tuned = cardTuneAttrs(design && preview ? preview.tune : saved);
  return {
    "data-surface": tuned.hasSurface || undefined,
    "data-surface-dark": tuned.darkSurface || undefined,
    "data-radius": tuned.hasRadius || undefined,
    "data-shadow": tuned.hasShadow || undefined,
    "data-pad": tuned.hasPad || undefined,
    style: tuned.vars,
  };
}

/** A card and what is done with it. On a phone the card takes the height over its foot, a tap on
 *  it shows the answer, a tap on the question hides it again, a swipe to the left goes on and one
 *  to the right goes back. Elsewhere it stands in the page's own
 *  layout. session: useStudySession's. children: draws a card of the session. ratings: the theme's four, hidden until the answer shows. */
export default function StudyStage({ session, ratings, children, design, paper }: StudyStageProps) {
  const root = useRef<HTMLDivElement | null>(null);
  const custom = Boolean(useFaceOf(design, session.cardCourse));
  const tuning = useStudyTuning(design);
  const { revealed, pending, reveal, hide, skip, back, given, only, course } = session;
  const word = given || only ? "Next" : "Skip";
  const end = {
    href: course ? href("course", { course: course.id }) : href("today"),
    word: only ? "Close" : "End session",
  };
  const show = () => {
    reveal();
    // the button goes away: the keyboard and the reader go on in the card
    const card = root.current?.querySelector("[data-slot]:not([data-wait])");
    card?.querySelector<HTMLElement>("section[tabindex]")?.focus({ preventScroll: true });
  };
  const cardId = session.card.id;
  // Focus the active card on entry and after rating/stepping so focus never drops to <body>.
  useEffect(() => {
    const el = root.current;
    if (cardId == null || !el || el.closest("[data-beside], [inert]")) return;
    const held = document.activeElement?.closest("dialog, input, textarea, [contenteditable]");
    if (held) return;
    const card = el.querySelector("[data-slot]:not([data-wait])");
    card?.querySelector<HTMLElement>("section[tabindex]")?.focus({ preventScroll: true });
  }, [cardId]);
  const tap = (at: Element) => {
    if (!revealed) show();
    else if (at.closest("[data-prompt]") && document.getSelection()?.type !== "Range") hide?.();
  };
  const slot = (at: StudyPlace) => ({
    id: at.card.id,
    place: at.position,
    words: `${at.card.question}\n${at.card.answer}`,
    short: isShortPrompt(at.card.question) ? session.motion?.align : undefined,
    draw: () => (
      <Face at={at} session={session} design={design} onReveal={show}>
        {children}
      </Face>
    ),
  });
  return (
    <div
      ref={root}
      className={`${styles.stage} ${cardStyles.tuning}`}
      data-custom={custom || undefined}
      data-books={!children || undefined}
      {...tuning}
    >
      {paper && !custom && session.cards && <DeckSize cards={session.cards} {...paper} />}
      <SwipeAway enabled={pending == null} word={word} onAway={skip} onBack={back} onTap={tap}>
        <CardSlots
          shown={slot(session)}
          before={session.before && slot(session.before)}
          after={session.after && slot(session.after)}
        />
      </SwipeAway>
      <StudyFoot
        preview={custom}
        revealed={revealed}
        onShow={show}
        onSkip={skip}
        skipWord={word}
        end={end}
      >
        {only ? (
          <LookNote
            position={session.position}
            total={session.total}
            onNext={skip}
            onBack={back}
            hidden={!revealed}
          />
        ) : given ? (
          <RatedNote rating={given} onNext={skip} hidden={!revealed} />
        ) : (
          ratings
        )}
      </StudyFoot>
    </div>
  );
}
