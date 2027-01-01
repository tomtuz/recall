import type { ReactNode } from "react";
import Scene from "../../components/Scene.tsx";
import ScrollArea from "../../components/ScrollArea.tsx";
import StudyGate from "../../components/StudyGate.tsx";
import { resolveStudyScene } from "../../components/studyLook.ts";
import { useLayouts } from "../layouts.ts";
import styles from "./Study.module.css";

type StudyAskProps = { look?: string; design?: string; due: number; bar: () => ReactNode };

/** The study page before its cards, on the same ground: where a swipe stops (phoneNav.ts). */
export default function StudyAsk({ look, design, due, bar }: StudyAskProps) {
  const choices = useLayouts()?.choices;
  const background = choices?.room ? `room:${choices.room}` : choices?.background;
  const { sceneArt } = resolveStudyScene(design, look, background);
  return (
    <>
      {bar()}
      <div data-swipe-window="">
        <main className={styles.room}>
          {sceneArt && <Scene art={sceneArt} />}
          <ScrollArea contentClassName={styles.end}>
            <StudyGate due={due} />
          </ScrollArea>
        </main>
      </div>
    </>
  );
}
