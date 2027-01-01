import type { Preview } from "../reports.ts";

type Page = "study" | "library" | "editor" | "home" | "settings" | "login" | "other";
type Step = "study-start" | "swipe-card" | "show-answer" | "rate" | "navigate" | "save" | "login";
type Route = "cards" | "auth" | "courses" | "media" | "library" | "other";

export function start(
  release: string,
  /** only asked for the number of a file, -1 for one that is not the app's own */
  files: { indexOf(url: string): number },
  state: () => { page: Page; phone: boolean; dark: boolean },
  post?: (url: string, init: RequestInit) => Promise<unknown>,
): {
  step(kind: Step): void;
  request(method: string, route: Route, status: number): void;
  listen(frame: Window): void;
  enable(): Promise<void>;
  disable(): void;
  page(kind: Page): void;
  /** its send() tells nothing: the outcome is known only to `post` */
  preview(sentence: string): Promise<(Omit<Preview, "send"> & { send(): void }) | undefined>;
};
