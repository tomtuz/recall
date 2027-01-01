// What the page knows about words: asked of the worker once each, then remembered; and the
// words the user added, kept in this browser and shared by every field and open tab.
import { inThemeFrame } from "../themeFrame.ts";
import type { SpellLang } from "./studyWords.ts";

export type SpellingChoice = "both" | "en" | "lt" | "off";

type CheckReply = { id: number; right?: boolean[]; found?: string[]; failed?: string };
type AskQuestion = { lang: SpellLang; words: string[] } | { langs: SpellLang[]; word: string };

/** The spelling choices of a card and the dictionaries each one asks. A word is right when any
 *  of them knows it: Lithuanian cards are full of English terms. */
export const SPELLING: [SpellingChoice, string, SpellLang[]][] = [
  ["both", "English and Lithuanian", ["en", "lt"]],
  ["en", "English", ["en"]],
  ["lt", "Lithuanian", ["lt"]],
  ["off", "Off", []],
];
const LANGS = Object.fromEntries(SPELLING.map(([id, , langs]) => [id, langs])) as Record<
  SpellingChoice,
  SpellLang[]
>;
const KEPT = "recall.ownWords";

const known: Record<SpellLang, Map<string, boolean>> = { en: new Map(), lt: new Map() };
const listeners = new Set<() => void>();
const waiting = new Map<
  number,
  { resolve: (reply: CheckReply) => void; reject: (error: Error) => void }
>();
let worker: Worker | null = null;
let broken = false;
let asked = 0;

export const isBroken = () => broken;
/** Called when a word was added or removed, and when the checker turned out not to work. */
export function onSpellingChange(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const tell = () => {
  for (const listener of listeners) listener();
};

/** Every open field looks at its words again. */
export const recheck = tell;

/** No worker, no dictionary: the browser's own checker takes over (RichField). */
function giveUp(reason: string) {
  if (broken) return;
  broken = true;
  console.warn(`Recall's spell check is off, the browser's is on: ${reason}`);
  for (const { reject } of waiting.values()) reject(new Error(reason));
  waiting.clear();
  worker?.terminate();
  tell();
}

function ask(question: AskQuestion): Promise<CheckReply> {
  if (broken) return Promise.reject(new Error("no spell check"));
  if (!worker) {
    try {
      worker = new Worker(new URL("./spell.worker.ts", import.meta.url), { type: "module" });
    } catch (error) {
      giveUp(String(error));
      return Promise.reject(error);
    }
    worker.onerror = (event) => giveUp(event.message || "the worker did not start");
    worker.onmessage = ({ data }: MessageEvent<CheckReply>) => {
      if (data.failed) return giveUp(data.failed);
      waiting.get(data.id)?.resolve(data);
      waiting.delete(data.id);
      return undefined;
    };
  }
  asked += 1;
  const id = asked;
  const to = worker;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    to.postMessage({ id, ...question });
  });
}

function readOwn(): Set<string> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) || "[]");
    return new Set(Array.isArray(kept) ? kept.filter((w) => typeof w === "string") : []);
  } catch {
    return new Set();
  }
}
let own = inThemeFrame ? new Set<string>() : readOwn();
if (!inThemeFrame && typeof window !== "undefined")
  window.addEventListener("storage", (event) => {
    if (event.key !== KEPT) return;
    own = readOwn();
    tell();
  });

export const isOwn = (word: string) => own.has(word.toLowerCase());
/** Adds a word to the user's own, or takes it out again. */
export function keepWord(word: string, keep = true) {
  if (!inThemeFrame) own = readOwn();
  if (keep) own.add(word.toLowerCase());
  else own.delete(word.toLowerCase());
  try {
    if (!inThemeFrame) localStorage.setItem(KEPT, JSON.stringify([...own]));
  } catch {
    /* kept until the page closes */
  }
  tell();
}

/** true or false, or undefined while nobody has asked about the word yet. */
export function isRight(word: string, choice: SpellingChoice): boolean | undefined {
  if (choice === "off" || isOwn(word)) return true;
  const answers = LANGS[choice].map((lang) => known[lang].get(word));
  if (answers.includes(true)) return true;
  return answers.includes(undefined) ? undefined : false;
}

/** Asks about the words not known yet; resolves when isRight can answer for all of them. */
export const learn = (words: string[], choice: SpellingChoice) =>
  Promise.all(
    LANGS[choice].map(async (lang) => {
      const fresh = [...new Set(words)].filter((word) => !known[lang].has(word));
      if (!fresh.length) return;
      const { right } = await ask({ lang, words: fresh });
      fresh.forEach((word, i) => {
        if (right) known[lang].set(word, right[i]);
      });
    }),
  );

export const suggest = async (word: string, choice: SpellingChoice): Promise<string[]> =>
  (await ask({ langs: LANGS[choice], word: word.normalize("NFC") })).found ?? [];
