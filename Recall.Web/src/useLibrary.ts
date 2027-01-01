// The signed-in library. A rating or an edit changes only what the server answered. All of it is read
// again after studying (ratings) and on coming back to the page (edits, also those of another tab).
import { useCallback, useEffect, useRef, useState } from "react";
import { becomeAccount, type Farewell, takeFarewell } from "./accountData.ts";
import * as Api from "./api.ts";
import type { CardDto } from "./apiTypes.ts";
import { failure } from "./failure.ts";
import { connect, followChoice } from "./faultReports.ts";
import { type Change, sameTexts } from "./libraryChanges.ts";
import { NOTHING, rated, reviewed } from "./libraryState.ts";
import { happened } from "./moments.ts";
import * as Offline from "./offline.ts";
import { useCardOpen } from "./onStage.ts";
import { sendKept } from "./serverFacts.ts";
import { hasEnded, leaveAccount, sessionBack, sessionEnds } from "./sessionEnded.ts";
import { setSignUpOpen } from "./signUp.ts";
import { DONE, type Toasts } from "./toasts.ts";

const RETRY_MS = 30_000;
// the design's page for it says "connection" only where these words do (PageTrouble.tsx)
const NO_SERVER = "Recall could not reach the server. Check your connection.";
const SERVER_FAULT = "The server had a problem. Try again in a moment.";
const TROUBLE =
  "Recall has a problem right now. You study from this device; ratings are sent when it is back.";
const ENDED: Farewell = { text: "Your session ended. Log in again to continue." };

// the design offers sign-up until told otherwise; here the server says it first (LibraryDto.signUpOpen)
setSignUpOpen(false);

// Overlap the first refresh with font and screen loading. Only the first mount consumes it.
const fastStart = import.meta.env.RECALL_PWA === "on" && Api.getCsrfToken();
let openingSession = fastStart ? Api.tryResumeSession().catch(() => false) : undefined;

/** "Welcome back" and "Account created." are a hello: on a phone they stay clear of the page's bar. */
const say = (toast: Toasts["add"], { text, moment }: Farewell) =>
  toast(text, moment && { tone: "hello" });

connect({
  token: () => Api.getAccessToken(),
  keep: (share) => Api.api.keepDiagnostics(share),
});

export function useLibrary(toast: Toasts["add"]) {
  const [library, setLibrary] = useState<Api.LibraryDto | null>(null);
  const me = library?.me;
  useEffect(() => followChoice(me?.id ?? null, me?.shareDiagnostics === true), [me]);
  const [offline, setOffline] = useState(false);
  const [loadError, setLoadError] = useState("");
  const loadSeq = useRef(0);
  const outstanding = useRef<number | null>(null);
  const reading = useRef(0); // reads on their way
  const edited = useRef<number | null>(null); // whose library has edits since it was last read
  const latest = useRef(library);
  useEffect(() => {
    latest.current = library;
  }, [library]);
  const cardOpen = useCardOpen();
  const changing = useRef(false); // logging in or out: that action finishes the change itself
  const shown = useRef<number | undefined>(undefined); // whose library is on the screen

  /** Studying goes on from this device; the page says whose problem it is. */
  const awayFor = useCallback((error: unknown) => {
    setOffline(true);
    setLoadError(Offline.isServerFault(error) ? TROUBLE : "");
  }, []);

  const acceptRating = useCallback((owner: number, result: CardDto) => {
    if (changing.current || hasEnded() || Api.getCurrentUser()?.id !== owner) return;
    loadSeq.current += 1;
    outstanding.current = owner;
    const patch = reviewed(result);
    Offline.saveProgress(owner, patch);
    setLibrary((lib) => (lib?.me?.id === owner ? { ...lib, cards: lib.cards.map(patch) } : lib));
  }, []);

  /** An edit the server took; false when the library must be read instead: the answer is not enough,
   *  ratings still wait here, or a read is on its way that may be from before the edit. */
  const acceptChange = useCallback(
    (owner: number | undefined, change: Change) => {
      if (owner === undefined || changing.current || hasEnded()) return false;
      if (Api.getCurrentUser()?.id !== owner || latest.current?.me?.id !== owner) return false;
      if (loadError || reading.current || Offline.keptReviews(owner).length) return false;
      const next = change(latest.current);
      if (!next) return false;
      latest.current = next; // another edit may be answered before the page is drawn
      edited.current = owner;
      Offline.saveChange(owner, change);
      setLibrary((lib) => (lib?.me?.id === owner ? (change(lib) ?? lib) : lib));
      return true;
    },
    [loadError],
  );

  // the newest read wins: a slow answer from before a change never replaces a newer one
  const reload = useCallback(async () => {
    if (hasEnded()) return; // the page keeps what it shows until somebody logs in
    loadSeq.current += 1;
    const seq = loadSeq.current;
    const late = () => seq !== loadSeq.current || changing.current || hasEnded();
    reading.current += 1;
    try {
      const owner = Api.getCurrentUser()?.id;
      const sent = await sendKept(owner);
      const kept = Offline.keptReviews(owner); // the server refused to take them now
      if (late()) return;
      const next = await Api.api.library();
      if (late()) return;
      if (becomeAccount(next.me?.id ?? "guest", next.me ? undefined : ENDED)) return;
      outstanding.current = null;
      edited.current = null;
      setSignUpOpen(next.signUpOpen);
      setLibrary(
        kept.length ? { ...next, cards: Offline.withKept(next.cards, kept, rated) } : next,
      );
      setOffline(false);
      setLoadError("");
      if (next.me) Offline.saveSnapshot({ ...next, me: next.me });
      if (sent) toast(`Synced ${sent} offline ${sent === 1 ? "rating" : "ratings"}.`, DONE);
    } catch (error) {
      if (late()) return;
      const cached = Offline.isUnreachable(error) ? Offline.loadSnapshot(rated) : null;
      if (cached) {
        if (becomeAccount(cached.me.id)) return;
        setLibrary((current) => current ?? cached);
        awayFor(error);
        return;
      }
      setLibrary((current) => current ?? NOTHING);
      const answered = error instanceof Api.ApiError;
      setLoadError(failure(error, answered ? SERVER_FAULT : NO_SERVER));
    } finally {
      reading.current -= 1;
    }
  }, [toast, awayFor]);

  const reconcile = useCallback(() => {
    if (offline || changing.current || hasEnded() || document.hidden) return;
    if (outstanding.current !== Api.getCurrentUser()?.id) return;
    outstanding.current = null;
    void reload();
  }, [offline, reload]);

  // A null stage covers the last rating, skipping the final card and leaving Study early.
  useEffect(() => {
    if (!cardOpen && library) reconcile();
  }, [cardOpen, library, reconcile]);
  useEffect(() => {
    const back = () => {
      if (!document.hidden) outstanding.current ??= edited.current;
      reconcile();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [reconcile]);

  useEffect(() => {
    let live = true;
    let resuming = false;
    const resume = () => {
      if (resuming) return;
      resuming = true;
      const session = openingSession ?? Api.tryResumeSession();
      openingSession = undefined;
      return session
        .catch(() => false)
        .finally(() => {
          resuming = false;
          if (live) void reload();
        });
    };
    void resume();
    const stop = Api.onSessionChange((user, expired) => {
      // what is being written stays: the log-in window opens over it (LoginAgain.tsx)
      if (!user && expired && shown.current !== undefined && !changing.current) {
        setOffline(false);
        setLoadError("");
        sessionEnds();
        return;
      }
      if (shown.current !== undefined && shown.current !== user?.id) {
        leaveAccount();
        if (!changing.current) becomeAccount(user?.id ?? "guest", user ? undefined : ENDED);
        return;
      }
      if (user && user.id === shown.current) sessionBack();
      // Another account's library leaves the screen now, not when the next read succeeds.
      setLibrary((lib) => (lib?.me && lib.me.id !== user?.id ? null : lib));
      if (!user) setOffline(false);
      // The refresh publishes a session change before it resolves. Its completion owns the read.
      if (!changing.current && !resuming) void reload();
    });
    window.addEventListener("online", resume);
    // somebody logged in again in another tab: this one goes on, or becomes that account's
    const elsewhere = (event: StorageEvent) => {
      if (event.key === Offline.SNAPSHOT && event.newValue && !changing.current && !hasEnded()) {
        const saved = Offline.loadSnapshot(rated);
        if (!saved || saved.me.id !== shown.current) return;
        if (latest.current && !sameTexts(latest.current, saved)) edited.current = saved.me.id;
        const byId = new Map(saved.cards.map((card) => [card.id, card]));
        setLibrary((lib) => {
          if (lib?.me?.id !== saved.me.id) return lib;
          const cards = lib.cards.map((card) => {
            const next = byId.get(card.id);
            return next && (next.reps ?? 0) > (card.reps ?? 0) ? next : card;
          });
          return { ...lib, cards };
        });
      }
      if (hasEnded() && !changing.current && event.key === Api.CSRF_STORAGE_KEY && event.newValue)
        void resume();
    };
    window.addEventListener("storage", elsewhere);
    return () => {
      live = false;
      stop();
      window.removeEventListener("storage", elsewhere);
      window.removeEventListener("online", resume);
    };
  }, [reload]);

  // A server that was down while the network stayed up sends no "online" event: retry.
  useEffect(() => {
    if (!offline) return undefined;
    const retry = setInterval(() => window.dispatchEvent(new Event("online")), RETRY_MS);
    return () => clearInterval(retry);
  }, [offline]);

  // what the page before this one had to say (accountData.ts)
  const viewer = library?.me ?? null;
  const loaded = library !== null;
  const viewerId = viewer?.id;
  useEffect(() => {
    shown.current = viewerId;
  }, [viewerId]);
  useEffect(() => {
    if (!loaded) return;
    const farewell = takeFarewell();
    if (!farewell) return;
    say(toast, farewell);
    if (farewell.moment)
      happened(farewell.moment, { viewer: viewer && { ...viewer, key: String(viewer.id) } });
  }, [loaded, viewer, toast]);

  /** Logs in or out: no read in between may answer for the account that is leaving. */
  const changeAccount = useCallback(
    async <T>(work: () => Promise<T>, next: (result: T) => [number | "guest", Farewell]) => {
      changing.current = true;
      try {
        const [id, farewell] = next(await work());
        if (becomeAccount(id, farewell)) return;
        sessionBack();
        say(toast, farewell); // the same account again
      } finally {
        changing.current = false;
      }
      await reload();
    },
    [reload, toast],
  );

  return {
    ...{ library, setLibrary, offline, awayFor, loadError, reload, changeAccount },
    ...{ acceptRating, acceptChange },
  };
}
