// The card somebody is studying right now, told by the study session (useStudySession) to parts
// beside the page: the mentor gives clues for it. { id, revealed }, or null between sessions.
import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from "react";

export type StageCard = {
  id: number;
  revealed: boolean;
} | null;

let now: StageCard = null;
const listeners = new Set<() => void>();

export function putOnStage(next: StageCard): void {
  if (now?.id === next?.id && now?.revealed === next?.revealed) return;
  now = next;
  for (const tell of listeners) tell();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

// A sample session folds its own bar without announcing cards to the learner's mentor.
export const PreviewStage = createContext<StageCard | undefined>(undefined);
export function useOnStage(): StageCard {
  const preview = useContext(PreviewStage);
  const active = useSyncExternalStore(subscribe, () => now);
  return preview === undefined ? active : preview;
}

/** Only whether a card is open: what asks this is not drawn again at every card. */
export function useCardOpen(): boolean {
  const preview = useContext(PreviewStage);
  const active = useSyncExternalStore(subscribe, () => now !== null);
  return preview === undefined ? active : preview !== null;
}

/** Calls `turned` at every next card and every shown or hidden answer, without a new drawing. */
export function useStageTurn(turned: () => void): void {
  const preview = useContext(PreviewStage);
  const latest = useRef(turned);
  useEffect(() => {
    latest.current = turned;
  });
  const key = `${preview?.id} ${preview?.revealed}`;
  const last = useRef(key);
  useEffect(() => {
    if (last.current !== key) latest.current();
    last.current = key;
  }, [key]);
  useEffect(() => subscribe(() => latest.current()), []);
}
