// Live emotional state for the mentor companion: responds smoothly to studying, slips, streaks,
// active typing/searching, and pausing on an unrevealed question.
import { useEffect, useState } from "react";
import { onMoment } from "./moments.ts";
import type { StageCard } from "./onStage.ts";

const PONDER_MS = 9000;
const CHECK_IDLE_MS = 3800;

export default function useMentorMood(stage: StageCard, _view?: string): string | null {
  const [pulse, setPulse] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [pondering, setPondering] = useState(false);

  // Moments from studying, creating courses, or writing cards trigger transient emotions
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const setTransient = (mood: string, ms: number) => {
      clearTimeout(timer);
      setPulse(mood);
      timer = setTimeout(() => setPulse(null), ms);
    };
    const off = onMoment((kind, detail) => {
      if (kind === "rated") {
        if (detail.rating === "again") setTransient("concerned", 4800);
        else if (detail.left === 0 || detail.rating === "good" || detail.rating === "easy")
          setTransient("pleased", 3600);
        else setTransient("thinking", 2600);
      } else if (kind === "wrote" || kind === "course" || kind === "registered") {
        setTransient("pleased", 3800);
      } else if (kind === "returned") {
        setTransient("noticing", 3200);
      }
    });
    return () => {
      clearTimeout(timer);
      off();
    };
  }, []);

  // Typing in an editor or search box makes the mentor lean in attentively ("checking")
  useEffect(() => {
    let idle: ReturnType<typeof setTimeout> | undefined;
    const bump = (event: Event) => {
      const t = event.target;
      if (!(t instanceof Element)) return;
      if (
        !t.closest("main") ||
        !t.closest("input, textarea, [contenteditable='true'], [role='textbox']")
      )
        return;
      setChecking(true);
      clearTimeout(idle);
      idle = setTimeout(() => setChecking(false), CHECK_IDLE_MS);
    };
    document.addEventListener("input", bump, true);
    document.addEventListener("keydown", bump, true);
    return () => {
      clearTimeout(idle);
      document.removeEventListener("input", bump, true);
      document.removeEventListener("keydown", bump, true);
    };
  }, []);

  // Studying an unrevealed card for >9s transitions into quiet "thinking"
  const unrevealed = stage && !stage.revealed ? stage.id : null;
  useEffect(() => {
    setPondering(false);
    if (!unrevealed) return undefined;
    const timer = setTimeout(() => setPondering(true), PONDER_MS);
    return () => clearTimeout(timer);
  }, [unrevealed]);

  return pulse ?? (checking ? "checking" : pondering ? "thinking" : null);
}
