import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCardOpen } from "../onStage.ts";
import { registerMountedMentor, useMenuOpen } from "../uiState.ts";
import useMentorPlace from "../useMentorPlace.ts";
import MentorFigure, { MentorDots } from "./MentorFigure.tsx";
import styles from "./MentorIcon.module.css";

const WAITS = 6000; // ms the dots run for a new word; then a small mark stays until it is read

type MentorIconProps = {
  mentor: { label: string; ground: string; src: string; srcSet: string };
  page: string;
  inHeader?: boolean;
  word?: { id?: string | number };
  mood?: string | null;
  away?: boolean;
  onOpen?: (fresh: boolean) => void;
  preview?: string;
};

/** The mentor as a small icon. inHeader (a phone): it stands still in the page's header, over nothing.
 *  Else (a PC's study page) it is tucked at the left edge, dragged to any height and to either side. A press opens the mentor itself (MentorChat): onOpen(is there a new word).
 *  word: the newest thing it said. away: it is in the chat now. preview: rest | thinking | unread, drawn in place (the gallery). */
function MentorIcon({
  mentor,
  page,
  inHeader = false,
  word = undefined,
  mood = null,
  away = undefined,
  onOpen = undefined,
  preview = undefined,
}: MentorIconProps) {
  const root = useRef<HTMLButtonElement | null>(null);
  const [thinking, setThinking] = useState(false);
  const [typing, setTyping] = useState(false);
  const [read, setRead] = useState(word?.id); // the id of the word read last, or said before it came
  const [before] = useState(word?.id);
  const place = useMentorPlace(root, page, !preview && !inHeader, true);
  const menuOpen = useMenuOpen();
  const onStage = useCardOpen();
  const compact = !preview && !inHeader && (onStage || page.includes("/course/"));
  const fresh = preview === "unread" || Boolean(word && word.id !== read);
  const ready = inHeader || place.ready;
  const id = word?.id;
  // only one that lies over the page needs room there
  useLayoutEffect(
    () => (preview || inHeader ? undefined : registerMountedMentor()),
    [preview, inHeader],
  );
  useEffect(() => {
    if (preview || inHeader) return undefined;
    const syncTyping = () =>
      setTyping(document.activeElement?.getAttribute("contenteditable") === "true");
    syncTyping();
    document.addEventListener("focusin", syncTyping);
    document.addEventListener("focusout", syncTyping);
    return () => {
      document.removeEventListener("focusin", syncTyping);
      document.removeEventListener("focusout", syncTyping);
    };
  }, [preview, inHeader]);
  useEffect(() => {
    if (!id || !ready || id === before) return undefined;
    setThinking(true);
    const timer = setTimeout(setThinking, WAITS, false);
    return () => clearTimeout(timer);
  }, [id, ready, before]);

  return (
    <button
      ref={root}
      type="button"
      className={styles.icon}
      aria-label={`${mentor.label}${fresh ? ", a new message" : ", tips"}`}
      data-mentor=""
      data-preview={preview}
      data-in-header={inHeader || undefined}
      aria-haspopup={inHeader ? "dialog" : undefined}
      data-ready={ready || undefined}
      data-away={away || undefined}
      data-compact={compact || undefined}
      data-typing={typing || undefined}
      data-menu-open={(!preview && !inHeader && menuOpen) || undefined}
      data-dragging={place.dragging || undefined}
      onClick={() => {
        if (place.wasDragged()) return;
        setThinking(false);
        setRead(id);
        onOpen?.(fresh);
      }}
      onPointerDown={inHeader ? undefined : place.grab}
      onKeyDown={inHeader ? undefined : place.nudge}
    >
      <span className={styles.face}>
        <MentorFigure mentor={mentor} mood={mood ?? "rest"} hideBadge sizes="4rem" />
      </span>
      {!inHeader && (
        <MentorDots on={preview === "thinking" || (thinking && fresh)} side={place.side} />
      )}
      {fresh && (inHeader || !thinking) && (
        <span className={styles.unread} data-side={inHeader ? "right" : place.side} />
      )}
    </button>
  );
}

export default memo(MentorIcon);
