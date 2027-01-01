import { recall, remember } from "./persist.ts";
import type { StoreState } from "./store.ts";

/** Set by a live Recall when its server is away or its data did not load; the sample app has none. */
export type AppHealth = {
  offline?: boolean;
  loadError?: string;
  reload?: () => void | Promise<void>;
};

type Someone = { id?: number | string; name: string; icon?: string | null };
type Coming = AppHealth & {
  ready?: boolean;
  viewer: Someone | null;
  state?: Pick<StoreState, "courses">;
};

/** here: the data came once · loading: not yet · failed: it never came, so nobody knows who this is */
export type Arrival = "here" | "loading" | "failed";
export const arrivalOf = ({ ready = true, loadError, viewer, state }: Coming): Arrival =>
  !ready ? "loading" : loadError && !viewer && !state?.courses.length ? "failed" : "here";

const SOMEONE: Someone = { name: "" };
const LEARNER = "learner-here";

/** Who the bars and the page are laid out for. Until the account is known it is whoever was here
 *  last, so nothing changes its place when the data comes; `waiting` keeps the account's place empty. */
export function whoIsHere<T extends Coming>(app: T): { user: T["viewer"]; waiting: boolean } {
  const arrival = arrivalOf(app);
  if (arrival === "here") return { user: app.viewer, waiting: false };
  const learner = arrival === "failed" || recall(LEARNER, false);
  return { user: learner ? SOMEONE : null, waiting: true };
}

/** Keeps for the next visit whether somebody was logged in, and nothing about them. */
export const rememberWho = (app: Coming) => {
  if (arrivalOf(app) === "here") remember(LEARNER, Boolean(app.viewer));
};
