// The pages a review goes through, the same in every theme: one click changes the account when
// the page needs another one, and opens it.
import type { Course, State, Viewer } from "./cardProtocol.ts";
import { go } from "./route.ts";
import { cardsOf, isOwner, topicsOf, userByKey, visibleCourses } from "./store.ts";
import type useRecallApp from "./useRecallApp.ts";

type RecallController = ReturnType<typeof useRecallApp>;

type ReviewPage = {
  value: string;
  label: string;
  view: string;
  dialog?: "login" | "register";
  deck?: "own" | "others";
};

type ReviewRoute = {
  view: string;
  course?: number | null;
  card?: number | null;
};

type ReviewDialog = {
  kind?: string;
  mode?: string;
} | null;

export const LOGGED_OUT: ReviewPage[] = [
  { value: "welcome", label: "Welcome page", view: "today" },
  { value: "log-in", label: "Log in", view: "today", dialog: "login" },
  { value: "sign-up", label: "Sign up", view: "today", dialog: "register" },
  { value: "public", label: "Public library", view: "library" },
  { value: "public-cards", label: "Public deck", view: "topic", deck: "others" },
];
export const LOGGED_IN: ReviewPage[] = [
  { value: "dashboard", label: "Home", view: "today" },
  { value: "library", label: "Library", view: "library" },
  { value: "deck", label: "Open deck", view: "course", deck: "own" },
  { value: "cards", label: "List of cards", view: "topic", deck: "own" },
  { value: "others-cards", label: "Another's deck", view: "topic", deck: "others" },
  { value: "study", label: "Study", view: "study" },
  { value: "stats", label: "Stats", view: "stats" },
  { value: "new-card", label: "New card", view: "add", deck: "own" },
  { value: "profile", label: "Profile", view: "profile" },
  { value: "security", label: "Security", view: "security" },
];

const count = (state: State, course: Course) =>
  topicsOf(state, course.id).reduce((n, topic) => n + cardsOf(state, topic.id).length, 0);

/** The address of the largest deck of this account, or of somebody else's. */
export function deckFor(state: State, viewer: Viewer | null, whose: "own" | "others") {
  const [course] = visibleCourses(state, viewer, whose === "own" ? "mine" : "others", "").sort(
    (a, b) => count(state, b) - count(state, a),
  );
  return course && { course: course.id, topic: topicsOf(state, course.id)[0]?.id };
}

/** Which of the pages is open: null when none of them is (a card being changed, say).
 *  dialog: the window over it. */
export function pageNow(
  { state, viewer }: { state: State; viewer: Viewer | null },
  route: ReviewRoute,
  dialog: ReviewDialog | undefined,
): string | null | undefined {
  if (dialog?.kind === "auth") return LOGGED_OUT.find((p) => p.dialog === dialog.mode)?.value;
  const deck = route.view === "course" || route.view === "topic";
  if (deck) {
    const course = state.courses.find((c) => c.id === route.course);
    if (!viewer) return "public-cards";
    return isOwner(viewer, course) ? (route.view === "course" ? "deck" : "cards") : "others-cards";
  }
  if (route.view === "add" && route.card) return null;
  return (viewer ? LOGGED_IN : LOGGED_OUT).find((p) => p.view === route.view)?.value ?? null;
}

/** Opens a page: `account.last` is who was logged in before, for a page that needs somebody. */
export function openPage(
  id: string,
  { app, account }: Pick<RecallController, "app" | "account">,
  mix?: { mix?: string; from?: "components"; returnQuery?: string },
) {
  const page = [...LOGGED_OUT, ...LOGGED_IN].find((p) => p.value === id);
  if (!page) return;
  const inside = LOGGED_IN.includes(page);
  const key = inside ? account.last : "guest";
  account.set(key);
  if (page.dialog) app.openAuth(page.dialog);
  else account.closeDialog();
  const deck = page.deck && deckFor(app.state, userByKey(app.state, key), page.deck);
  go(page.view, { ...deck, ...mix });
}
