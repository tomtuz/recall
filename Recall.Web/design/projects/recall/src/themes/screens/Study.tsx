import { useEffect, useMemo, useRef, useState } from "react";
import { plainText } from "../../cardText.ts";
import Button from "../../components/Button.tsx";
import CharcoalEmptyState from "../../components/CharcoalEmptyState.tsx";
import CharcoalStudyCard from "../../components/CharcoalStudyCard.tsx";
import EmptyState from "../../components/EmptyState.tsx";
import OliveEmptyState from "../../components/OliveEmptyState.tsx";
import OliveStudyCard from "../../components/OliveStudyCard.tsx";
import PaperCard from "../../components/PaperCard.tsx";
import Scene from "../../components/Scene.tsx";
import ScrollArea from "../../components/ScrollArea.tsx";
import Spoken from "../../components/Spoken.tsx";
import StudyStage, { type StudyPlace } from "../../components/StudyStage.tsx";
import { resolveStudyScene } from "../../components/studyLook.ts";
import { href } from "../../route.ts";
import { hasCard, useOpenStudy } from "../../useStudySession.ts";
import { cardStyleOf } from "../cardStyles.ts";
import charcoal from "../charcoal/CharcoalTheme.module.css";
import { useLayouts } from "../layouts.ts";
import olive from "../olive/OliveTheme.module.css";
import { definition } from "../projectThemes.ts";
import { StudyRatings, StudyResult } from "../StudyParts.tsx";
import styles from "./Study.module.css";

const BODY: Record<string, string> = { gilt: "gilt" };

type StudyProps = {
  look?: string;
  design?: string;
  bar: (extra?: Record<string, unknown>) => React.ReactNode;
};

/** One card at a time with its four ratings under it. The session is useStudySession's, the paper
 *  is the deck's own card style. look: temples (a painting low behind the card) · gilt (a thick
 *  card with a gold edge) · plain. */
export default function Study({ look, design, bar }: StudyProps) {
  const session = useOpenStudy();
  const { course } = session;
  const back = course ? href("course", { course: course.id }) : href("today");
  const backLabel = course ? "Back to the deck" : "Back to Home";
  const choices = useLayouts()?.choices;
  const defaults = definition(design)?.card;
  const background = choices?.room ? `room:${choices.room}` : choices?.background;
  const { sceneArt } = resolveStudyScene(design, look, background);
  const scene = sceneArt && <Scene art={sceneArt} />;
  // the same bar for every card: only the settings, the theme or another deck draw it again
  const top = useMemo(() => bar(), [bar]);

  const [cardNote, setCardNote] = useState("");
  const currentId = hasCard(session) ? session.card.id : null;
  const currentPos = session.position;
  const currentTotal = session.total;
  const currentQuestion = hasCard(session) ? session.card.question : "";
  const seenCard = useRef<string | number | null>(null); // the first card is said too
  useEffect(() => {
    if (currentId == null || seenCard.current === currentId) return;
    seenCard.current = currentId;
    setCardNote(`Card ${currentPos} of ${currentTotal}. ${plainText(currentQuestion)}`);
  }, [currentId, currentPos, currentTotal, currentQuestion]);

  // the two first study pages of Charcoal and Olive; every other look is one page for all themes
  const cloth = look === "bookcloth";
  const cotton = look === "cotton";
  const surface = cotton ? olive : cloth ? charcoal : null;
  if (session.total === 0 || session.done || !hasCard(session)) {
    const Empty = cotton ? OliveEmptyState : cloth ? CharcoalEmptyState : EmptyState;
    const end =
      session.total === 0 ? (
        <Empty
          level={1}
          title="Nothing to study right now"
          className={surface?.endCard}
          actions={
            cotton ? (
              <a href={back}>{backLabel}</a>
            ) : (
              <Button variant="strong" href={back}>
                {backLabel}
              </Button>
            )
          }
        >
          {session.emptyNote}
        </Empty>
      ) : (
        <StudyResult
          session={session}
          variant={(surface ? look : defaults?.summary) ?? "painted"}
          back={back}
          label={backLabel}
          className={surface?.endCard}
        />
      );
    return (
      <>
        {bar()}
        <main className={surface?.studyMain ?? styles.room}>
          {scene}
          {!surface ? (
            <ScrollArea contentClassName={styles.end}>{end}</ScrollArea>
          ) : cloth ? (
            <div className={charcoal.endWrap}>{end}</div>
          ) : (
            end
          )}
        </main>
      </>
    );
  }
  const draw = ({ card, cardCourse, position, revealed }: StudyPlace) => {
    const cardProps = {
      card,
      course: cardCourse ?? undefined,
      position,
      total: session.total,
      revealed,
      onReveal: session.reveal,
      onHide: session.hide,
    };
    if (cloth) return <CharcoalStudyCard {...cardProps} />;
    if (cotton) return <OliveStudyCard {...cardProps} />;
    return (
      <PaperCard
        {...cardProps}
        body={BODY[look ?? ""] ?? "stack"}
        frame={cardStyleOf(cardCourse)}
      />
    );
  };
  const heading = (
    <>
      <h1 className={styles.heading}>
        {session.only ? "Looking through" : "Studying"} {course ? course.title : "all decks"}
      </h1>
      <Spoken words={cardNote} />
    </>
  );
  const stage = (
    <StudyStage
      design={design}
      session={session}
      paper={surface ? undefined : { body: BODY[look ?? ""], frame: cardStyleOf(course) }}
      ratings={
        <StudyRatings
          session={session}
          variant={(surface ? design : look === "gilt" ? "pills" : defaults?.ratings) ?? "boxes"}
        />
      }
    >
      {draw}
    </StudyStage>
  );
  return (
    <>
      {top}
      {surface ? (
        <main className={surface.studyMain} data-card-view="">
          {scene}
          {heading}
          {stage}
          <p className={surface.studyHint}>
            {session.revealed
              ? session.only
                ? "Press → for the next card, Space to hide the answer"
                : "Press 1–4 to rate, Space to hide the answer"
              : "Press Space to reveal the answer, → for the next card, ← to go back"}
          </p>
        </main>
      ) : (
        <main className={styles.room}>
          {scene}
          {heading}
          <div className={styles.stand} data-card-view="">
            {stage}
          </div>
        </main>
      )}
    </>
  );
}
