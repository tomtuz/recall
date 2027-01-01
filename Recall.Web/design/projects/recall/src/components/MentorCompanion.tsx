import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { covers, taken } from "../mentorSpot.ts";
import { registerMountedMentor, useMenuOpen } from "../uiState.ts";
import useMentorNotice from "../useMentorNotice.ts";
import useMentorPlace from "../useMentorPlace.ts";
import IconButton from "./IconButton.tsx";
import { IconClose, IconRotate } from "./Icons.tsx";
import styles from "./MentorCompanion.module.css";
import MentorFigure, { MentorDots } from "./MentorFigure.tsx";

const THINK = 1200; // ms the dots run before a word
const reading = (text: string) => 2600 + text.length * 55;
const DOTS = 9000; // ms the dots stay when there is no room for the word itself
/** Whether the open bubble would hide something of the page. Its place is known while it is shut. */
function hides(figure: HTMLElement | null, bubble: HTMLElement | null) {
  const page = figure?.closest("[data-palette]");
  if (!figure || !page || !bubble) return false;
  const { left, top } = figure.getBoundingClientRect();
  const [x, y] = [left + bubble.offsetLeft, top + bubble.offsetTop];
  return covers(taken(page), {
    left: x,
    top: y,
    right: x + bubble.offsetWidth,
    bottom: y + bubble.offsetHeight,
  });
}
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type MentorTip = {
  id?: string | number;
  text: string;
  href?: string;
  onSelect?: () => void;
  action?: string;
  next?: string;
  here?: boolean;
  mood?: string;
  to?: number;
};

type MentorCompanionProps = {
  mentor: { label: string; ground: string; src: string; srcSet: string };
  tips: MentorTip[];
  page: string;
  about?: string;
  word?: MentorTip;
  mood?: string | null;
  onPutAway?: () => void;
  preview?: string;
};

/** A painted mentor in a medallion that lies over the page and can be dragged anywhere (arrow
 *  keys move it too). It turns to a pointer that comes near; under it, the bubble opens.
 *  tips: [{ text, href | onSelect, action }] (tips.ts), a press shows the next one.
 *  page: where it looks for a free place anew. about: what its tips are about, when that
 *  changes on one page. word: something to say unasked (remarks.js): dots first, then the bubble
 *  for as long as it takes to read. Where the bubble would hide a part of the page it keeps to the
 *  dots, and says the word when somebody asks; one that was there before the mentor came is not said again. On a phone MentorIcon takes its place.
 *  preview: rest | notice | thinking | open, drawn in place (the gallery). */
export default function MentorCompanion({
  mentor,
  tips,
  page,
  about = page,
  word = undefined,
  mood: liveMood = null,
  onPutAway = undefined,
  preview = undefined,
}: MentorCompanionProps) {
  const root = useRef<HTMLElement | null>(null);
  const bust = useRef<HTMLImageElement | null>(null);
  const bubble = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(about);
  const [said, setSaid] = useState<MentorTip | null>(null); // the word on offer, kept while its bubble closes
  const [before] = useState(word);
  const [phase, setPhase] = useState<string | null>(null); // thinking | saying | waiting
  const bubbleId = useId();
  if (shown !== about) {
    // another page, or another card to study, has its own tips
    setShown(about);
    setIndex(0);
    setHover(false);
    setPinned(false);
    if (said?.here) setPhase(null);
  }
  const place = useMentorPlace(root, page, !preview);
  const menuOpen = useMenuOpen();
  useLayoutEffect(() => (preview ? undefined : registerMountedMentor()), [preview]);
  const near = useMentorNotice(root, !preview);
  const open = preview === "open" || ((hover || pinned || phase === "saying") && !place.dragging);
  const thinking =
    preview === "thinking" || ((phase === "thinking" || phase === "waiting") && !open);
  const noticed = near || thinking || open || preview === "notice";
  const mood =
    preview === "concerned" || preview === "checking" || preview === "pleased"
      ? preview
      : thinking
        ? "thinking"
        : open && said?.mood
          ? said.mood
          : (liveMood ?? (noticed ? "noticing" : "rest"));
  const tip = said ?? tips[index % tips.length];

  const close = () => {
    setHover(false);
    setPinned(false);
    setPhase(null);
  };
  // asked for by hand it gives the page's tips, unless a word is waiting
  const ask = () => {
    const gone = bubble.current && getComputedStyle(bubble.current).visibility === "hidden";
    if (gone && !phase) setSaid(null);
  };
  const nod = () =>
    calm() ||
    bust.current?.animate([{}, { transform: "translateY(5%) rotate(-2deg)", offset: 0.4 }, {}], {
      duration: 340,
      easing: "ease-out",
    });
  useEffect(() => {
    if (!word || word === before) {
      setSaid(null);
      setPhase(null);
      return undefined;
    }
    if (!place.ready) return undefined;
    setSaid(word);
    setPhase("thinking");
    let end: ReturnType<typeof setTimeout> | undefined;
    const speak = setTimeout(() => {
      const wait = hides(root.current, bubble.current);
      setPhase(wait ? "waiting" : "saying");
      end = setTimeout(setPhase, wait ? DOTS : reading(word.text), null);
    }, THINK);
    return () => {
      clearTimeout(speak);
      clearTimeout(end);
    };
  }, [word, before, place.ready]);
  useEffect(() => {
    if (!pinned) return undefined;
    const away = (event: PointerEvent) =>
      !root.current?.contains(event.target as Node) && setPinned(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [pinned]);

  function press() {
    if (place.wasDragged()) return;
    // the first press on a closed bubble opens it; the next ones turn to another tip
    ask();
    if (open) {
      setIndex((i) => (said ? (said.to ?? 0) : i + 1));
      setSaid(null);
    }
    setPinned(true);
    nod();
  }

  return (
    <aside
      ref={root}
      className={styles.companion}
      aria-label={`${mentor.label}, tips`}
      data-mentor=""
      data-preview={preview}
      data-ready={place.ready || undefined}
      data-menu-open={(!preview && menuOpen) || undefined}
      data-dragging={place.dragging || undefined}
      data-open={open || undefined}
      data-side={place.side}
      data-rise={place.rise}
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        ask();
        setHover(true);
      }}
      // the keys stay with the page (Space shows the answer), a mouse never takes them
      onMouseDown={(e) => e.preventDefault()}
      onPointerLeave={() => setHover(false)}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        close();
      }}
    >
      <button
        type="button"
        className={styles.figure}
        aria-label={open ? (tip.next ?? "Another tip") : `A tip from ${mentor.label}`}
        aria-expanded={open}
        aria-controls={bubbleId}
        onClick={press}
        onPointerDown={place.grab}
        onKeyDown={place.nudge}
      >
        <MentorFigure
          ref={bust}
          mentor={mentor}
          near={noticed}
          mood={mood}
          side={place.side}
          hideBadge={thinking || open}
        />
      </button>
      <MentorDots on={thinking} gone={open} side={place.side} />
      <div ref={bubble} id={bubbleId} className={styles.bubble} aria-live="polite">
        <p key={said ? `word ${said.id}` : index} className={styles.text}>
          {tip.text}
        </p>
        <span className={styles.row}>
          {tip.action &&
            (tip.href ? (
              <a className={styles.action} href={tip.href} onClick={close}>
                {tip.action}
              </a>
            ) : (
              <button
                type="button"
                className={styles.action}
                onClick={() => {
                  close();
                  tip.onSelect?.();
                }}
              >
                {tip.action}
              </button>
            ))}
          {tips.length > 1 && (
            <button type="button" className={styles.next} onClick={press}>
              {tip.next ?? "Another tip"}
            </button>
          )}
          <span className={styles.tools}>
            {place.moved && (
              <IconButton
                size="sm"
                label="Back to its own place"
                icon={<IconRotate size={15} />}
                onClick={place.home}
              />
            )}
            <IconButton
              size="sm"
              label="Put the mentor away"
              icon={<IconClose size={15} />}
              onClick={onPutAway}
            />
          </span>
        </span>
      </div>
    </aside>
  );
}
