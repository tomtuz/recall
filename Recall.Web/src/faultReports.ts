// What a visitor's page says when something breaks: the recorder (visit/) joined to
// Recall's server, the choice kept with the account and the windows of the design (reports.ts).
import { onMoment } from "./moments.ts";
import type { AppReports } from "./reports.ts";
import { start } from "./visit/faults.js";

type Door = {
  /** the log-in of now; only a report with device details carries it */
  token: () => string | null;
  /** keeps the choice with the account */
  keep: (share: boolean) => Promise<unknown>;
};

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const own = (url: string) =>
  url.startsWith(`${location.origin}/assets/`) ? /-([\w-]{8})\.js$/.exec(url)?.[1] : undefined;
/** A program file as a number, 0 to 4095: the first two signs of the name its build gave it. */
export const files = {
  indexOf(url: string) {
    const name = own(url);
    return name ? ALPHABET.indexOf(name[0]) * 64 + ALPHABET.indexOf(name[1]) : -1;
  },
};

const PAGES = { today: "home", study: "study", add: "editor", edit: "editor" } as const;
const LIBRARY = /^(library|course|topics?|stats)$/;
export function pageOf(hash: string) {
  const view = new URLSearchParams(hash.split("?")[1] ?? "").get("view") ?? "today";
  if (Object.hasOwn(PAGES, view)) return PAGES[view as keyof typeof PAGES];
  return LIBRARY.test(view) ? "library" : "other";
}

const KINDS = /\/(cards|auth|courses|media|library)\b/;
/** The kind of thing asked for, never its number or its words. */
export const routeOf = (path: string) =>
  (KINDS.exec(path.split("?")[0])?.[1] ?? "other") as Parameters<Recorder["request"]>[1];

type Recorder = ReturnType<typeof start>;
let recorder: Recorder | null = null;
let door: Door = { token: () => null, keep: async () => {} };
let sharing = false;
let sending: Promise<unknown> = Promise.resolve();

/** A site that asks for a cookie of its own needs it here too. Recall's server passes no cookie and no
 *  log-in on. */
function post(url: string, init: RequestInit) {
  const token = sharing ? door.token() : null;
  sending = fetch(url, {
    ...init,
    credentials: "same-origin",
    headers: { ...init.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  }).then((answer) => {
    if (!answer.ok) throw new Error("not taken");
  });
  return sending;
}

const release = () =>
  own(document.querySelector<HTMLScriptElement>('script[src*="/assets/index-"]')?.src ?? "") ??
  "dev";

/** Before anything else of the page runs, so that a fault while it starts is heard too. */
export function startFaultReports() {
  if (recorder) return;
  recorder = start(
    release(),
    files,
    () => ({
      page: pageOf(location.hash),
      phone: innerWidth <= 640,
      dark: getComputedStyle(document.body).colorScheme !== "light",
    }),
    post,
  );
  const { step, page } = recorder;
  let last = pageOf(location.hash);
  addEventListener("hashchange", () => {
    const next = pageOf(location.hash);
    if (next === last) return;
    last = next;
    step(next === "study" ? "study-start" : "navigate");
    page(next);
  });
  onMoment((kind) => {
    if (kind === "rated") step("rate");
  });
}

/** A finished request, 0 when no answer came. What the server refuses for a good reason (a wrong password, a
 *  taken name) and a device without a connection are no faults. */
export function requestDone(method: string, path: string, status: number) {
  if ((status >= 400 && status < 500) || (status === 0 && !navigator.onLine)) return;
  recorder?.request(method, routeOf(path), status);
}

/** Whose "off" the server has not heard yet: until then this browser stays off by itself. */
const OFF = "recall.share-off";
const unheard = {
  get: () => {
    try {
      return localStorage.getItem(OFF);
    } catch {
      return null;
    }
  },
  set: (id: string | null) => {
    try {
      if (id) localStorage.setItem(OFF, id);
      else localStorage.removeItem(OFF);
    } catch {
      /* storage blocked: off until the page is loaded again */
    }
  },
};
/** Counts every switch and every change of account: an "on" that is overtaken stays off. */
let switches = 0;
let account: number | null = null;
let told: Promise<boolean> = Promise.resolve(true);
/** The server hears the choices one after the other. False: another choice or account came meanwhile. */
function tell(share: boolean) {
  const mine = switches;
  told = told
    .catch(() => false)
    .then(async () => {
      if (mine === switches) await door.keep(share);
      return mine === switches;
    });
  return told;
}
const tellOff = () => tell(false).then((heard) => heard && unheard.set(null));

/** The account's choice, each time the library arrives; with nobody logged in it is off. */
export function followChoice(id: number | null, kept: boolean) {
  if (id !== account) switches++;
  account = id;
  const waits = id !== null && unheard.get() === String(id);
  if (waits) void tellOff().catch(() => {});
  turn(id !== null && kept && !waits);
}

/** Ticked with a new account: kept before the page starts again as that person, and never what stops a sign-up. */
export const shareFromStart = () =>
  Promise.race([door.keep(true).catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);

function turn(share: boolean) {
  if (share === sharing) return;
  sharing = share;
  if (share) void recorder?.enable().catch(() => {});
  else recorder?.disable();
}

/** For the design's windows. `sharing`: null for a guest, who has no account to keep a choice with. */
export function reportsFor(id: number | null, reload: () => Promise<unknown>): AppReports {
  return {
    get sharing() {
      return id === null ? null : sharing;
    },
    async enable() {
      if (!door.token()) throw new Error("Log in first.");
      switches++;
      if (!(await tell(true))) return; // switched off or logged out meanwhile
      unheard.set(null);
      turn(true);
      void reload();
    },
    disable() {
      switches++;
      turn(false); // at once here, whatever the server says
      if (id === null) return;
      unheard.set(String(id));
      tellOff().then(reload, () => {});
    },
    async preview(sentence) {
      const made = await recorder?.preview(sentence);
      if (!made) return undefined;
      const send = async () => {
        const before = sending;
        made.send();
        // the recorder sends nothing when the report is too large or was taken back
        if (sending === before) throw new Error("The report was not sent.");
        return sending;
      };
      return { body: made.body, send };
    },
  };
}

export const connect = (to: Door) => {
  door = to;
};
