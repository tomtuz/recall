// The account surfaces' one door to a real server. Without `app.account` they run on the sample
// (accountSample.ts). Plain logic only; useAccount.ts connects it to React.
import { DONE, type ToastOptions } from "./toasts.ts";

export type AccountSession = {
  id: string;
  /** Short label of the browser; null when unknown. */
  device: string | null;
  /** ISO dates. */
  startedAt: string;
  expiresAt: string;
  active: boolean;
  current: boolean;
};
/** `qr` is an image address (a data URI) of the provisioning code. */
export type TwoFactorSetup = { secret: string; qr?: string };

/** One signed-in account. Make one object per sign-in and keep it: a new object loads everything
 *  again. A method that fails rejects; the message of an AccountError is shown as it is, any
 *  other error gets a general sentence. */
export type AccountService = {
  /** False once this account signed out or another one signed in: late answers are dropped. */
  isCurrent: () => boolean;
  /** Resolves when the name is stored; `app.viewer.name` follows from the owner of `app`. */
  saveName: (name: string) => Promise<unknown>;
  listSessions: () => Promise<AccountSession[]>;
  revokeSession: (id: string) => Promise<unknown>;
  twoFactorStatus: () => Promise<{ enabled: boolean }>;
  setupTwoFactor: () => Promise<TwoFactorSetup>;
  enableTwoFactor: (code: string) => Promise<unknown>;
  disableTwoFactor: (code: string) => Promise<unknown>;
};

/** What the account surfaces need from `app`. */
export type AccountApp = {
  viewer: { id: number };
  twoFactor: boolean;
  setTwoFactor: (enabled: boolean) => void;
  renameUser: (name: string, options?: { silent?: boolean }) => Promise<unknown>;
  toast: (message: string, options?: ToastOptions) => void;
  account?: AccountService | null;
};

export const WRONG_CODE = "That code did not match. Codes change every 30 seconds.";
const ACCOUNT_CHANGED = "The signed-in account changed. Open this page again.";

/** A failure whose message may be shown; `wrong-code` always shows the usual code sentence. */
export class AccountError extends Error {
  reason?: "wrong-code";
  constructor(message: string, reason?: "wrong-code") {
    super(message);
    this.name = "AccountError";
    this.reason = reason;
  }
}

function messageOf(error: unknown, fallback: string): string {
  if (!(error instanceof AccountError)) return fallback;
  return error.reason === "wrong-code" ? WRONG_CODE : error.message || fallback;
}

/** The sample: no server stands behind it. A real app always names `account`, null for a guest. */
export const isSample = (app: object): boolean => !("account" in app);

export const accountIsCurrent = (app: AccountApp) => app.account?.isCurrent() ?? true;

/** Saves the display name: true, or the message to show. Never rejects. */
export async function saveName(
  app: AccountApp,
  name: string,
  { silent = false } = {},
): Promise<true | string> {
  if (!accountIsCurrent(app)) return ACCOUNT_CHANGED;
  try {
    if (!app.account) {
      const result = await app.renameUser(name, { silent });
      return typeof result === "string" ? result : true;
    }
    await app.account.saveName(name);
    if (!silent && accountIsCurrent(app)) app.toast("Profile saved.", DONE);
    return true;
  } catch (error) {
    return messageOf(error, "Your name could not be saved. Try again.");
  }
}

type Loaded<T> = { value: T | null; busy: boolean; error: string };
export type AccountState = {
  twoFactor: Loaded<boolean>;
  sessions: Loaded<AccountSession[]>;
  /** Sessions being signed out now, and why the last one failed. */
  ending: string[];
  endError: string;
};
export const EMPTY_ACCOUNT: AccountState = {
  twoFactor: { value: null, busy: true, error: "" },
  sessions: { value: null, busy: true, error: "" },
  ending: [],
  endError: "",
};

let made = 0;

/** What is known about one account, shared by every open surface. The two-factor secret is never
 *  kept here: it goes to the panel that asked for it. */
export function createAccountStore(service: AccountService) {
  let state = EMPTY_ACCOUNT;
  const listeners = new Set<() => void>();
  const turn = { twoFactor: 0, sessions: 0 };
  const set = (patch: Partial<AccountState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  // only the newest read counts, and a finished change outdates a read that began before it
  async function load<K extends "twoFactor" | "sessions">(
    key: K,
    read: () => Promise<AccountState[K]["value"]>,
    fallback: string,
  ) {
    if (!service.isCurrent()) return;
    turn[key] += 1;
    const mine = turn[key];
    const put = (part: Partial<Loaded<unknown>>) =>
      set({ [key]: { ...state[key], ...part } } as Partial<AccountState>);
    const stale = () => mine !== turn[key] || !service.isCurrent();
    put({ busy: true, error: "" });
    try {
      const value = await read();
      if (!stale()) put({ value, busy: false });
    } catch (error) {
      if (!stale()) put({ busy: false, error: messageOf(error, fallback) });
    }
  }
  const loadSessions = () =>
    load("sessions", () => service.listSessions(), "The sessions could not be loaded.");

  made += 1;
  return {
    id: made,
    snapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    loadSessions,
    clearEndError: () => set({ endError: "" }),
    loadTwoFactor: () =>
      load(
        "twoFactor",
        async () => (await service.twoFactorStatus()).enabled,
        "Your two-factor setting could not be loaded.",
      ),
    async setup(): Promise<TwoFactorSetup | string> {
      if (!service.isCurrent()) return ACCOUNT_CHANGED;
      try {
        const setup = await service.setupTwoFactor();
        return service.isCurrent() ? setup : ACCOUNT_CHANGED;
      } catch (error) {
        return messageOf(error, "Two-factor could not be set up. Try again.");
      }
    },
    async setTwoFactor(on: boolean, code: string): Promise<true | string> {
      if (!service.isCurrent()) return ACCOUNT_CHANGED;
      try {
        await (on ? service.enableTwoFactor(code) : service.disableTwoFactor(code));
      } catch (error) {
        return messageOf(error, `Two-factor could not be turned ${on ? "on" : "off"}. Try again.`);
      }
      if (!service.isCurrent()) return ACCOUNT_CHANGED;
      turn.twoFactor += 1;
      set({ twoFactor: { value: on, busy: false, error: "" } });
      return true;
    },
    async endSession(id: string): Promise<true | string> {
      if (!service.isCurrent()) return ACCOUNT_CHANGED;
      set({ ending: [...state.ending, id], endError: "" });
      let result: true | string = true;
      try {
        await service.revokeSession(id);
      } catch (error) {
        result = messageOf(error, "The session could not be signed out. Try again.");
      }
      if (!service.isCurrent()) return ACCOUNT_CHANGED;
      const ending = state.ending.filter((other) => other !== id);
      if (result !== true) {
        set({ ending, endError: result });
        void loadSessions(); // it may have ended by itself
        return result;
      }
      turn.sessions += 1;
      const value = state.sessions.value?.map((s) => (s.id === id ? { ...s, active: false } : s));
      set({ ending, sessions: { value: value ?? null, busy: false, error: "" } });
      return true;
    },
  };
}
export type AccountStore = ReturnType<typeof createAccountStore>;

const stores = new WeakMap<AccountService, { viewer: number; store: AccountStore }>();

/** The store of this service and viewer; another viewer never sees what the last one loaded. */
export function accountStore(service: AccountService, viewer: number): AccountStore {
  const known = stores.get(service);
  if (known?.viewer === viewer) return known.store;
  const store = createAccountStore(service);
  stores.set(service, { viewer, store });
  return store;
}

const DAY = 86_400_000;
const midnight = (date: Date) => new Date(date).setHours(0, 0, 0, 0);

/** A session in the words of the table. */
export function sessionRow(session: AccountSession, now = new Date()) {
  const from = new Date(session.startedAt);
  const ago = Math.round((midnight(now) - midnight(from)) / DAY);
  const left = Math.ceil((new Date(session.expiresAt).getTime() - now.getTime()) / DAY);
  const clock = from.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const day = ago <= 0 ? "Today" : "Yesterday";
  return {
    id: session.id,
    device: session.device ?? "Unknown device",
    started: ago > 1 ? `${ago} days ago` : `${day}, ${clock}`,
    expires: !session.active ? "ended" : left <= 1 ? "within a day" : `in ${left} days`,
    active: session.active,
    current: session.current,
  };
}
export type AccountSessionRow = ReturnType<typeof sessionRow>;
