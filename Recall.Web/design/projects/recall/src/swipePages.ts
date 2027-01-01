// The pages a finger turns on a phone, in the order they lie beside each other.
import { oneHome } from "./oneHome.ts";

export type SwipePage = { id: string; name: string; view: string };

/** The pages of the bottom row themselves turn; a deck's window or a settings page does not. */
const TURNS = new Set(["today", "library", "study", "study-ask", "stats"]);
export const turnsAt = (view: string) => TURNS.has(view);

const GUEST: SwipePage[] = [
  { id: "today", name: "Home", view: "today" },
  { id: "library", name: "Library", view: "library" },
];
const LEARNER: SwipePage[] = [
  { id: "today", name: "Today", view: "today" },
  { id: "library", name: "Library", view: "library" },
  { id: "study", name: "Study", view: "study-ask" }, // a swipe stops before the cards and asks
  { id: "stats", name: "Stats", view: "stats" },
];
const ONE: SwipePage[] = [{ id: "today", name: "Home", view: "today" }, ...LEARNER.slice(2)];
export const swipePages = (user: unknown) => (!user ? GUEST : oneHome() ? ONE : LEARNER);

/** The pages a header names; a guest's own front page is behind the owl. */
export const headerPages = (user: unknown) =>
  swipePages(user).filter(({ id }) => user || id !== "today");

/** The page of the row that is lit: a deck and its cards belong to the page with the courses. */
export const litPage = (id: string | undefined, user: unknown) =>
  id === "library" && user && oneHome() ? "today" : id;

/** The page so many places on; behind the last one comes the first again. */
export const swipeTo = (pages: SwipePage[], at: number, by: number): SwipePage | undefined =>
  at < 0 || pages.length < 2
    ? undefined
    : pages[(((at + by) % pages.length) + pages.length) % pages.length];

/** Which of them an address shows. */
export const swipePageOf = (view: string) => (view === "study-ask" ? "study" : view);
