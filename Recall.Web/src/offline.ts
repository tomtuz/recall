// Offline study: the last library snapshot and the ratings given while the server was out of
// reach, kept in this browser (localStorage). Ratings are replayed in order once it answers.
// All of it belongs to one account, OWNER: the user of the shared refresh cookie.
import type { LibraryCard, LibraryDto, LibraryMe, RatingId } from "./apiTypes.ts";
import type { Change } from "./libraryChanges.ts";
import { withReviewLock } from "./reviewLock.ts";

type SignedInLibrary = LibraryDto & { me: LibraryMe };
interface Snapshot {
  at: number;
  library: SignedInLibrary;
}
interface QueuedReview {
  operationId?: string; // absent in a queue saved before review receipts
  userId?: number;
  cardId: number;
  rating: RatingId;
  at: number;
}

const OWNER = "recall.offline.owner";
export const SNAPSHOT = "recall.offline.library";
const QUEUE = "recall.offline.reviews";
const ENTRY = `${QUEUE}.`;
const DAY = 86_400_000;

const read = <T>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

const remove = (...keys: string[]) => {
  try {
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    /* storage blocked: nothing was kept */
  }
};
// Old versions kept one array. New writes and acknowledgements each touch only one operation.
const legacy = () => read<QueuedReview[]>(QUEUE, []);
const entryKeys = () => {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(ENTRY));
  } catch {
    return [];
  }
};
const entryKey = (userId: number, id: string) => `${ENTRY}${userId}.${id}`;
const queue = () =>
  [...legacy(), ...entryKeys().flatMap((key) => read<QueuedReview | null>(key, null) ?? [])].sort(
    (a, b) => a.at - b.at,
  );
const snapshot = () => read<Snapshot | null>(SNAPSHOT, null);
const statusOf = (error: unknown) => (error as { status?: number } | null | undefined)?.status ?? 0;

/** A session of `userId` started or resumed: drops whatever another account left here. */
export function adoptOwner(userId: number) {
  if (snapshot()?.library?.me?.id !== userId) remove(SNAPSHOT);
  remove(...entryKeys().filter((key) => !key.startsWith(entryKey(userId, ""))));
  const old = legacy();
  const own = old.filter((r) => r.userId === userId);
  if (!own.length) remove(QUEUE);
  else if (own.length !== old.length) write(QUEUE, own);
  write(OWNER, userId);
}

/** The session expired: its library is gone, its unsent ratings wait for the same account. */
export const endSession = () => remove(OWNER, SNAPSHOT);

/** Logout: nothing of the account stays in this browser. */
export const clearAll = () => remove(OWNER, SNAPSHOT, QUEUE, ...entryKeys());

/** A network failure or a server error, not an answer like 401/404. */
export const isUnreachable = (error: unknown) => !(statusOf(error) >= 400 && statusOf(error) < 500);

/** It was reached and failed: not the learner's connection. */
export const isServerFault = (error: unknown) => statusOf(error) >= 500;

/** Ignored for any account but the owner (a tab still signed in as the previous one). */
export function saveSnapshot(library: SignedInLibrary) {
  if (library.me.id === read(OWNER, null)) write(SNAPSHOT, { at: Date.now(), library });
}

/** An edit the server took, in the saved library too. Its days go on from the day it was read. */
export function saveChange(userId: number, change: Change) {
  const saved = snapshot();
  if (!saved || saved.library.me?.id !== userId || read(OWNER, null) !== userId) return;
  const library = change(saved.library);
  if (library) write(SNAPSHOT, { ...saved, library });
}

/** Update the confirmed card only. Other cards still age from the original snapshot time. */
export function saveProgress(userId: number, patch: (card: LibraryCard) => LibraryCard) {
  const saved = snapshot();
  if (!saved || saved.library.me?.id !== userId || read(OWNER, null) !== userId) return;
  const days = Math.floor((Date.now() - saved.at) / DAY);
  saved.library.cards = saved.library.cards.map((card) => {
    const updated = patch(card);
    if (updated !== card && updated.dueInDays != null) updated.dueInDays += days;
    return updated;
  });
  write(SNAPSHOT, saved);
}

type Schedule = (card: LibraryCard, rating: RatingId) => LibraryCard;

/** Ratings of `userId` that the server does not have yet. */
export const keptReviews = (userId: number | undefined) =>
  queue().filter((r) => r.userId === userId);

/** `cards` as they are after the `kept` ratings; the others are `days` older than they say. */
export function withKept(
  cards: LibraryCard[],
  kept: ReturnType<typeof keptReviews>,
  schedule: Schedule,
  days = 0,
) {
  const ratings = new Map<number, typeof kept>();
  for (const r of kept) ratings.set(r.cardId, [...(ratings.get(r.cardId) ?? []), r]);
  return cards.map((c) => {
    const own = ratings.get(c.id) ?? [];
    const last = own.at(-1);
    const card = own.reduce((now, r) => schedule(now, r.rating), c); // each on top of the one before
    const ago = last ? Math.floor((Date.now() - last.at) / DAY) : days;
    return ago && card.dueInDays != null ? { ...card, dueInDays: card.dueInDays - ago } : card;
  });
}

/** The cached snapshot with the queued ratings applied (`schedule`) and due days moved forward
 *  by the days since it was saved. */
export function loadSnapshot(schedule: Schedule): SignedInLibrary | null {
  const saved = snapshot();
  const owner = saved?.library?.me?.id;
  if (!saved || !owner || owner !== read(OWNER, null)) return null;
  const days = Math.floor((Date.now() - saved.at) / DAY);
  const cards = withKept(saved.library.cards, keptReviews(owner), schedule, days);
  return { ...saved.library, cards };
}

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  // On plain HTTP development origins only getRandomValues is available.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(........)(....)(....)(....)/, "$1-$2-$3-$4-");
}

/** Persist before sending, including when a reload might interrupt an online request. */
export function queueReview(userId: number, cardId: number, rating: RatingId) {
  const operationId = newId();
  const saved = write(entryKey(userId, operationId), {
    userId,
    cardId,
    rating,
    at: Date.now(),
    operationId,
  });
  return { operationId, saved };
}

export function removeReview(userId: number, operationId: string) {
  remove(entryKey(userId, operationId));
  const rest = legacy();
  const index = rest.findIndex((r) => r.userId === userId && r.operationId === operationId);
  if (index < 0) return;
  rest.splice(index, 1);
  if (rest.length) write(QUEUE, rest);
  else remove(QUEUE);
}

/** Sends the signed-in user's queued ratings oldest first; stops at the first unreachable failure and keeps the rest.
 *  A rating the server refuses (card deleted, not yours) is dropped. Returns how many were sent. */
export async function flushReviews(
  userId: number | undefined,
  send: (cardId: number, rating: RatingId, operationId: string) => Promise<unknown>,
) {
  if (!userId || !queue().length) return 0;
  return withReviewLock(async (renew) => {
    let sent = 0;
    // Upgrade old entries once under the tab lock. Never send an ID we could not persist.
    const old = legacy();
    if (old.some((r) => r.userId === userId && !r.operationId)) {
      for (const item of old) if (item.userId === userId) item.operationId ||= newId();
      if (!write(QUEUE, old)) return 0;
    }
    for (const next of keptReviews(userId)) {
      if (renew && !(await renew())) break;
      if (read(OWNER, null) !== userId || !next.operationId) break;
      try {
        await send(next.cardId, next.rating, next.operationId);
        sent++;
      } catch (error) {
        if (isUnreachable(error) || [401, 429].includes(statusOf(error))) break;
      }
      removeReview(userId, next.operationId);
    }
    return sent;
  });
}
