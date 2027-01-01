// The design keeps looks, drafts and own words in this browser under one name for everybody. Here each
// account has its own set: the live entries are the ones of the account in WHO, and the others lie
// packed away in BAG. They change places while no module of the design has read any yet: main.tsx
// imports this file first, and another account means a fresh start of the page.
import { blockStorage, leaveAccount } from "./sessionEnded.ts";

const WHO = "recall.account.now";
const NEXT = "recall.account.next";
const BAG = "recall.account.kept.";
const NOTE = "recall.account.note";
const LAB = "recall-lab:v1:";
const DRAFT = `${LAB}draft.`;
/** Kept by viewer id already (the design's studyDays.ts and studyAnswers.ts). */
const BY_VIEWER = [`${LAB}study-days`, `${LAB}study-answers`];
const BESIDE = ["recall.ownWords", "recall.spellLang", "recall.editorWidth"];

export type Identity = number | "guest";
/** Said once the page stands again: a note, and what happened for the mentor. */
export type Farewell = { text: string; moment?: "returned" | "registered" };

const mine = (key: string) =>
  (key.startsWith(LAB) && !BY_VIEWER.includes(key)) || BESIDE.includes(key);
const live = () => Object.keys(localStorage).filter(mine);

function change(from: string, to: string) {
  const entries = Object.fromEntries(live().map((key) => [key, localStorage.getItem(key) ?? ""]));
  if (import.meta.env.RECALL_PWA && from !== "guest") {
    for (const key of Object.keys(localStorage)) {
      if (BY_VIEWER.includes(key) || (key.startsWith(BAG) && key !== `${BAG}guest`))
        localStorage.removeItem(key);
    }
  } else localStorage.setItem(BAG + from, JSON.stringify(entries));
  for (const key of Object.keys(entries)) localStorage.removeItem(key);
  let kept: Record<string, string> = {};
  try {
    kept = JSON.parse(localStorage.getItem(BAG + to) ?? "{}") ?? {};
  } catch {
    /* unreadable: this account starts afresh */
  }
  for (const [key, value] of Object.entries(kept))
    if (mine(key)) localStorage.setItem(key, String(value));
  localStorage.removeItem(BAG + to);
}

function start(): string {
  try {
    const now = localStorage.getItem(WHO) ?? "guest";
    const next = localStorage.getItem(NEXT);
    if (!next) return now;
    if (next !== now) {
      change(now, next);
      localStorage.setItem(WHO, next);
    }
    localStorage.removeItem(NEXT);
    return next;
  } catch {
    blockStorage();
    return "guest";
  }
}

let now = typeof window === "undefined" ? "guest" : start();
const writer = now;
let signingOut = false;

/** Another tab may already have swapped the active slots before our pagehide runs. */
export function canWriteDraft() {
  try {
    return !signingOut && (localStorage.getItem(WHO) ?? "guest") === writer;
  } catch {
    return false;
  }
}

if (typeof window !== "undefined")
  // another tab changed places: what this one holds belongs to somebody else now
  window.addEventListener("storage", (event) => {
    if (event.key === WHO && event.newValue && event.newValue !== now) {
      leaveAccount();
      window.location.reload();
    }
  });

/** Only the same identity can continue editing in this document. */
export function becomeAccount(id: Identity, farewell?: Farewell): boolean {
  const next = String(id);
  if (next === now) return false;
  leaveAccount();
  try {
    localStorage.setItem(NEXT, next);
  } catch {
    blockStorage();
    return true;
  }
  try {
    if (farewell) sessionStorage.setItem(NOTE, JSON.stringify(farewell));
  } catch {
    // The optional greeting cannot prevent an account change.
  }
  now = next;
  window.location.reload();
  return true;
}

/** After logging out no unsaved card text stays behind; after a session that ran out it does. */
export function dropDrafts() {
  signingOut = true;
  try {
    for (const key of live()) if (key.startsWith(DRAFT)) localStorage.removeItem(key);
  } catch {
    /* storage is blocked: no draft was kept */
  }
}

/** What becomeAccount left to say; only once. */
export function takeFarewell(): Farewell | null {
  try {
    const note = sessionStorage.getItem(NOTE);
    sessionStorage.removeItem(NOTE);
    return note ? (JSON.parse(note) as Farewell) : null;
  } catch {
    return null;
  }
}
