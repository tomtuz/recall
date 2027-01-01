// The page's controller, in the place of the design's own (contract.ts compares the two): the same
// actions, on the server instead of on samples.
import { startTransition, useCallback, useMemo, useState } from "react";
import { dropDrafts } from "./accountData.ts";
import * as Api from "./api.ts";
import type { RatingId } from "./apiTypes.ts";
import { type Card, type CardsDocument, type Topic, toText } from "./cardProtocol.ts";
import { changer, courseActions } from "./courseActions.ts";
import { failure } from "./failure.ts";
import { reportsFor, shareFromStart } from "./faultReports.ts";
import { keepForGuest, useSeenState } from "./guestCards.ts";
import { NOTHING, rated, stateOf, useCourseLooks } from "./libraryState.ts";
import { liveAccount } from "./liveAccount.ts";
import * as Offline from "./offline.ts";
import { go } from "./route.ts";
import { serverFacts } from "./serverFacts.ts";
import { hasEnded } from "./sessionEnded.ts";
import { isSignUpOpen } from "./signUp.ts";
import { cardsOf, type StoreCourse, schedule, topicsOf } from "./store.ts";
import { keepAnswer } from "./studyAnswers.ts";
import { countAnswer } from "./studyDays.ts";
import { CARD_GONE, createToasts, DONE, type Toasts } from "./toasts.ts";
import { useCardDeletes } from "./useCardDeletes.ts";
import { useLibrary } from "./useLibrary.ts";

export type RecallDialog =
  | { kind: "auth"; mode: "login" | "register" }
  | { kind: "course"; course?: StoreCourse }
  | { kind: "course-icon"; course: StoreCourse }
  | { kind: "course-cover"; course: StoreCourse }
  | { kind: "user-icon"; returnTo: string | null }
  | { kind: "profile"; tab: string }
  | { kind: "import" }
  | { kind: "ai"; course: StoreCourse }
  | { kind: "new-topic"; courseId: number }
  | { kind: "topic"; topic: Topic }
  | { kind: "delete-card"; card: Card }
  | { kind: "delete-course"; course: StoreCourse }
  | { kind: "delete-topic"; topic: Topic }
  | null;
type SignIn = {
  mode: string;
  email: string;
  password?: string;
  name?: string;
  code?: string;
  share?: boolean;
};

const LOGOUT_MS = 5000; // a server that does not answer keeps nobody signed in on this screen

/** What only this browser does. */
const onThisDevice = (toast: Toasts["add"]) => ({
  async copyText(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(message, DONE);
    } catch {
      toast("Copying was blocked by the browser; select the text instead.");
    }
  },
  /** Saves a document as a .json file on the person's device (nothing is uploaded). */
  saveJson(name: string, doc: CardsDocument) {
    const url = URL.createObjectURL(new Blob([toText(doc)], { type: "application/json" }));
    const link = Object.assign(document.createElement("a"), {
      href: url,
      download: `${name}.json`,
    });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    toast(`Saved ${name}.json.`, DONE);
  },
  async copyCard(card: Card) {
    const { copyCard } = await import("./editor/copyCard.ts");
    if (await copyCard(card)) toast("Card copied.", DONE);
    else toast("Copying was blocked by the browser.");
  },
});

export default function useRecallApp() {
  const [toasts] = useState(createToasts);
  const { add: toast, clearSkipped } = toasts;
  const [dialog, showDialog] = useState(
    (): RecallDialog => (location.hash === "#login" ? { kind: "auth", mode: "login" } : null),
  );
  // opens once its part is here (components/DialogSlot.tsx), closes at once
  const setDialog = useCallback((next: RecallDialog) => {
    if (next) startTransition(() => showDialog(next));
    else showDialog(null);
  }, []);
  const closeDialog = useCallback(() => showDialog(null), []);
  const { library, setLibrary, offline, awayFor, loadError, reload, changeAccount, ...answers } =
    useLibrary(toast);
  const { acceptRating, acceptChange } = answers;
  const {
    hidden,
    remove: hideCard,
    flush: sendDeletes,
  } = useCardDeletes(toast, reload, acceptChange);
  const { looks, style } = useCourseLooks();

  const me = library?.me ?? null;
  const viewer = useMemo(() => (me ? { ...me, key: String(me.id) } : null), [me]);
  const viewerId = me?.id;
  const account = useMemo(
    () => (viewerId === undefined ? null : liveAccount(viewerId, reload)),
    [viewerId, reload],
  );
  const facts = useMemo(() => (viewerId === undefined ? null : serverFacts(viewerId)), [viewerId]);
  const stored = useMemo(() => {
    const all = stateOf(library ?? NOTHING, looks);
    return hidden.size ? { ...all, cards: all.cards.filter((c) => !hidden.has(c.id)) } : all;
  }, [library, looks, hidden]);
  const deleted = useMemo(
    () => (library?.cards ?? []).filter((card) => hidden.has(card.id)),
    [library, hidden],
  );
  const state = useSeenState(stored, !viewer);
  const ready = library !== null;

  const app = useMemo(() => {
    const requireLogin = () => setDialog({ kind: "auth", mode: "login" });
    const waiting = !offline
      ? ""
      : loadError
        ? "Recall has a problem right now. Studying works; changes wait until it is back."
        : "You are offline. Studying works; changes wait until Recall reaches the server.";
    const tools = {
      ...{ state, signedIn: Boolean(viewer), waiting, toast, reload, setDialog },
      accept: acceptChange,
      sendDeletes: (topicId: number) =>
        sendDeletes(deleted.filter((card) => card.topicId === topicId).map((card) => card.id)),
    };
    const change = changer(tools);
    const actions = courseActions(tools);
    const signOut = async () => {
      const deadline = new Promise<false>((done) => setTimeout(() => done(false), LOGOUT_MS));
      await Promise.race([sendDeletes(), deadline]);
      await changeAccount(
        () => Promise.race([Api.logout(), deadline]),
        (confirmed) => {
          dropDrafts();
          go("today");
          const text = confirmed
            ? "Logged out."
            : "Logged out on this device. The server didn’t confirm.";
          return ["guest", { text }];
        },
      );
    };
    const keepRating = (id: number, rating: RatingId) => {
      setLibrary(
        (lib) =>
          lib && { ...lib, cards: lib.cards.map((c) => (c.id === id ? rated(c, rating) : c)) },
      );
    };
    return {
      ...onThisDevice(toast),
      ...actions,
      state,
      viewer,
      ready,
      offline,
      loadError,
      reload,
      account,
      reports: reportsFor(viewer?.id ?? null, reload),
      /** Read from the server only when somebody looks at them (liveFacts.ts). */
      facts,
      twoFactor: Boolean(viewer?.twoFactor),
      setTwoFactor(on: boolean) {
        toast(on ? "Two-factor is on." : "Two-factor is off.", DONE);
        void reload();
      },
      toast,
      clearSkipped,
      /** The server makes a course's short code: without this the dialog does not ask for one. */
      codeFromTitle: undefined,
      requireLogin,
      openAuth: (mode: "login" | "register") =>
        setDialog({ kind: "auth", mode: isSignUpOpen() ? mode : "login" }),
      async logout() {
        // The expired-session dialog already warns before its own close action.
        if (!hasEnded() && Offline.keptReviews(viewer?.id).length) {
          toast("Logging out will discard unsent ratings.", {
            tone: "told",
            action: { label: "Log out anyway", onSelect: signOut },
          });
          return;
        }
        await signOut();
      },
      newCourse: () => (viewer ? setDialog({ kind: "course" }) : requireLogin()),
      editCourse: (course: StoreCourse) => setDialog({ kind: "course", course }),
      editIcon: (course: StoreCourse) => setDialog({ kind: "course-icon", course }),
      editCover: (course: StoreCourse) => setDialog({ kind: "course-cover", course }),
      editPicture: (returnTo: string | null = null) => setDialog({ kind: "user-icon", returnTo }),
      openProfile: (tab = "profile") =>
        viewer ? setDialog({ kind: "profile", tab }) : requireLogin(),
      openImport: () => (viewer ? setDialog({ kind: "import" }) : requireLogin()),
      /** The server has no AI: tools/adapt.mjs takes the design's ways here out. */
      openAi: (_course: StoreCourse) => {},
      deleteCourse(course: StoreCourse) {
        setDialog({ kind: "delete-course", course });
        if (topicsOf(state, course.id).length) void actions.lookAgain("course", course.id);
      },
      newTopic: (courseId: number) => setDialog({ kind: "new-topic", courseId }),
      renameTopic: (topic: Topic) => setDialog({ kind: "topic", topic }),
      deleteTopic(topic: Topic) {
        setDialog({ kind: "delete-topic", topic });
        if (cardsOf(state, topic.id).length) void actions.lookAgain("topic", topic.id);
      },
      async saveCover(course: StoreCourse, cover: string | undefined): Promise<true | string> {
        if (!style(course.id, { cover })) return "This browser could not keep the picture.";
        setDialog(null);
        toast("Picture saved.", DONE);
        return true;
      },
      /** The paper every card of a course is drawn on (themes/cardStyles.ts). */
      styleCards: (courseId: number, cardStyle: string) => void style(courseId, { cardStyle }),
      deleteCard: (card: Card) => setDialog({ kind: "delete-card", card }),
      async confirmDeleteCard(card: Card): Promise<true | string> {
        if (waiting) return waiting;
        setDialog(null);
        hideCard(card.id);
        return true;
      },
      async rateCard(id: number, rating: string): Promise<boolean> {
        const unsaved = () => {
          toast("Couldn’t save your rating.", { tone: "told" });
          return false;
        };
        if (!viewer) {
          const card = state.cards.find((c) => c.id === id);
          return (card && keepForGuest(schedule(card, rating))) || unsaved();
        }
        const given = rating as RatingId;
        const { operationId, saved } = Offline.queueReview(viewer.id, id, given);
        if (offline) {
          if (!saved) return unsaved();
          keepRating(id, given);
        } else
          try {
            const result = await Api.api.reviewCard(id, given, operationId);
            Offline.removeReview(viewer.id, operationId);
            acceptRating(viewer.id, result.card);
          } catch (error) {
            if (!Offline.isUnreachable(error)) {
              Offline.removeReview(viewer.id, operationId);
              // deleted on another device: read again, and the session goes on without it
              if (error instanceof Api.ApiError && error.status === 404) {
                toast(...CARD_GONE);
                void reload();
              } else toast(failure(error, "The rating was not saved. Try again."));
              return false;
            }
            awayFor(error);
            if (!saved) return unsaved();
            keepRating(id, given);
          }
        countAnswer(viewer.id, rating);
        keepAnswer(viewer.id, id, rating);
        return true;
      },
      async savePicture(icon: string | null, returnTo: string | null = null) {
        const result = await change(
          () => Api.api.updateProfile({ icon: icon ?? "" }),
          "Could not save the picture.",
        );
        if (result !== true) return result;
        setDialog(returnTo === "profile" ? { kind: "profile", tab: "profile" } : null);
        toast(icon ? "Picture saved." : "Picture removed.", DONE);
        return true;
      },
      async renameUser(name: string, { silent = false } = {}) {
        const result = await change(
          () => Api.api.updateProfile({ displayName: name }),
          "Could not save your name.",
        );
        if (result !== true) {
          if (!silent) toast(result);
        } else if (!silent) toast("Profile saved.", DONE);
        return result;
      },
      async signIn({
        mode,
        email,
        password = "",
        name = "",
        code,
        share = false,
      }: SignIn): Promise<true | string> {
        const login = mode === "login";
        try {
          await changeAccount(
            () =>
              login
                ? Api.login(email.trim(), password, code || undefined)
                : Api.register(email.trim(), password, name.trim()).then(async (user) => {
                    if (share) await shareFromStart();
                    return user;
                  }),
            (user) => [
              user.id,
              login
                ? { text: `Welcome back, ${user.displayName.split(" ")[0]}.`, moment: "returned" }
                : { text: "Account created.", moment: "registered" },
            ],
          );
          // what stood open under the log-in window goes on (LoginAgain.tsx)
          showDialog((open) => (open?.kind === "auth" ? null : open));
          return true;
        } catch (error) {
          if (error instanceof Api.ApiError && error.code === "TOTP_REQUIRED") return "totp";
          if (error instanceof Api.ApiError && error.code === "INVALID_CREDENTIALS")
            return "That email and password do not match an account.";
          return failure(error);
        }
      },
    };
  }, [
    state,
    viewer,
    account,
    facts,
    ready,
    offline,
    loadError,
    toast,
    clearSkipped,
    reload,
    changeAccount,
    acceptRating,
    acceptChange,
    setDialog,
    setLibrary,
    awayFor,
    deleted,
    style,
    hideCard,
    sendDeletes,
  ]);

  const key = viewer?.key ?? "guest";
  return {
    app,
    toasts,
    dialog,
    closeDialog,
    /** The design's review box changes sample accounts with this; the app has neither. */
    account: { key, set: (_key: string) => {}, last: key, lastLabel: "", closeDialog },
    reset: () => {},
  };
}
