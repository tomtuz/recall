// Writing one card, the same in every theme: what the two fields need, the keys that belong to
// the whole card, spelling, copying, preview and the shortcuts window. A theme only places the
// fields and <CardTools {...tools} />.
import {
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { LIMITS } from "../parseBulk.ts";
import { SPELLING, type SpellingChoice } from "../spelling/checker.ts";
import { inThemeFrame } from "../themeFrame.ts";
import { CARD_KEYS } from "./commands.ts";
import { copyCard } from "./copyCard.ts";
import { comboOf } from "./keys.ts";

type CardDraft = { question: string; answer: string };
type CardErrors = { question?: string; answer?: string };
type Focusable = { focus: () => void; readonly element: HTMLElement | null };
type CardRefs = {
  question?: RefObject<Focusable | null>;
  answer?: RefObject<Focusable | null>;
};
type UseCardWritingOptions = {
  draft: CardDraft;
  errors?: CardErrors;
  onChange: (patch: Partial<CardDraft>) => void;
  onSave: () => void;
  refs?: CardRefs;
  enterSaves?: boolean;
  disabled?: boolean;
};

const KEPT = "recall.spellLang";
function readSpelling(): SpellingChoice {
  if (inThemeFrame) return "both";
  try {
    const kept = localStorage.getItem(KEPT);
    return SPELLING.some(([id]) => id === kept) ? (kept as SpellingChoice) : "both";
  } catch {
    return "both";
  }
}

/** draft, errors, onChange(patch), onSave(); `refs`: { question, answer } when the page needs
 *  them; `enterSaves`: Enter in the answer saves too (quick add). */
export default function useCardWriting({
  draft,
  errors = {},
  onChange,
  onSave,
  refs = {},
  enterSaves = false,
  disabled = false,
}: UseCardWritingOptions) {
  const own = {
    question: useRef<Focusable | null>(null),
    answer: useRef<Focusable | null>(null),
  };
  const question = refs.question ?? own.question;
  const answer = refs.answer ?? own.answer;
  const [spelling, setSpelling] = useState<SpellingChoice>(readSpelling);
  const [open, setOpen] = useState<string | null>(null); // "preview" | "help"
  const [copied, setCopied] = useState(0); // counts copies made by the shortcut; below zero: the last one failed
  const latest = useRef({ draft, onChange, onSave });
  useLayoutEffect(() => {
    latest.current = { draft, onChange, onSave };
  });

  const spell = useCallback((next: SpellingChoice) => {
    setSpelling(next);
    if (inThemeFrame) return;
    try {
      localStorage.setItem(KEPT, next);
    } catch {
      /* not kept */
    }
  }, []);
  useEffect(() => {
    if (inThemeFrame) return;
    const onStorage = (event: StorageEvent) => event.key === KEPT && setSpelling(readSpelling());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const save = useCallback(() => latest.current.onSave(), []);
  const help = useCallback(() => setOpen("help"), []);
  const toAnswer = useCallback(() => answer.current?.focus(), [answer]);
  const onQuestion = useCallback((text: string) => latest.current.onChange({ question: text }), []);
  const onAnswer = useCallback((text: string) => latest.current.onChange({ answer: text }), []);
  const copy = useCallback(() => copyCard(latest.current.draft), []);
  /** A copied card pasted into an empty question fills both parts, never over written words. */
  const pasteCard = useCallback(
    (card: CardDraft) => {
      const { question: q, answer: a } = latest.current.draft;
      if (q.trim() || a.trim()) return false;
      latest.current.onChange(card);
      queueMicrotask(() => answer.current?.focus());
      return true;
    },
    [answer],
  );

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    // a window opened from the card (preview, a picture) has keys of its own
    const inside =
      (event.target as Element | null)?.closest?.("dialog") ===
      event.currentTarget.closest("dialog");
    if (!inside || event.defaultPrevented) return;
    const id = CARD_KEYS.get(comboOf(event))?.id;
    if (!id) return;
    event.preventDefault();
    if (event.repeat) return;
    if (id === "save") save();
    else if (id === "copy")
      void copy().then((ok) => setCopied((n) => (Math.abs(n) + 1) * (ok ? 1 : -1)));
    else if (id === "spelling") {
      const at = SPELLING.findIndex(([lang]) => lang === spelling);
      spell(SPELLING[(at + 1) % SPELLING.length][0]);
    } else setOpen(id);
  }

  const shared = { lang: spelling, onHelp: help, onSave: save, disabled };
  const close = useCallback(() => setOpen(null), []);
  const shown = open === "preview" ? draft : null; // a closed preview redraws nothing
  return {
    onKeyDown,
    question: {
      ...shared,
      ref: question,
      label: "Question",
      value: draft.question,
      onChange: onQuestion,
      onEnter: toAnswer,
      onPasteCard: pasteCard,
      max: LIMITS.question,
      error: errors.question,
      placeholder: "What do you want to remember?",
    },
    answer: {
      ...shared,
      ref: answer,
      label: "Answer",
      value: draft.answer,
      onChange: onAnswer,
      onEnter: enterSaves ? save : undefined,
      max: LIMITS.answer,
      error: errors.answer,
      placeholder: "The answer, in your own words",
    },
    tools: useMemo(
      () => ({
        draft: shown,
        spelling,
        onSpelling: spell,
        onCopy: copy,
        copied,
        open,
        onOpen: setOpen,
        onClose: close,
      }),
      [shown, spelling, spell, copy, copied, open, close],
    ),
  };
}
