// Two-factor and sessions for the account surfaces: from `app.account`, or the sample without it.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { checkSampleCode, SAMPLE_SECRET, SAMPLE_SESSIONS } from "./accountSample.ts";
import {
  type AccountApp,
  accountIsCurrent,
  accountStore,
  EMPTY_ACCOUNT,
  sessionRow,
  type TwoFactorSetup,
} from "./accountService.ts";
import { recall, remember } from "./persist.ts";
import { DONE } from "./toasts.ts";

const never = () => () => {};
const empty = () => EMPTY_ACCOUNT;

function useStore(app: AccountApp) {
  const store = app.account ? accountStore(app.account, app.viewer.id) : null;
  const snapshot = store?.snapshot ?? empty;
  return { store, state: useSyncExternalStore(store?.subscribe ?? never, snapshot, snapshot) };
}

/** True while the surface is on screen; a failure that comes later is told in a toast. */
export function useOnScreen() {
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  return shown;
}

export function useTwoFactor(app: AccountApp) {
  const { store, state } = useStore(app);
  const shown = useOnScreen();
  useEffect(() => void store?.loadTwoFactor(), [store]);

  const change = async (on: boolean, code: string): Promise<true | string> => {
    if (!store) {
      const result = checkSampleCode(code);
      if (result === true) app.setTwoFactor(on);
      return result;
    }
    const result = await store.setTwoFactor(on, code);
    if (accountIsCurrent(app)) {
      if (result === true) app.toast(on ? "Two-factor is on." : "Two-factor is off.", DONE);
      else if (!shown.current) app.toast(result);
    }
    return result;
  };
  return {
    /** Changes with the account, so a half-done setup never carries over. */
    key: store ? `account-${store.id}` : `sample-${app.viewer.id}`,
    /** null: not known yet. */
    enabled: store ? state.twoFactor.value : app.twoFactor,
    error: store ? state.twoFactor.error : "",
    retry: () => void store?.loadTwoFactor(),
    setup: async (): Promise<TwoFactorSetup | string> =>
      store ? store.setup() : { secret: SAMPLE_SECRET },
    change,
  };
}
export type TwoFactor = ReturnType<typeof useTwoFactor>;

// Only example device rows live here. A connected account always asks its service.
const SESSIONS = "sample-ended-sessions";
function sampleEnds() {
  const saved = recall<unknown>(SESSIONS);
  return Array.isArray(saved) ? saved.filter((v): v is string => typeof v === "string") : [];
}

function watchEnds(change: () => void) {
  window.addEventListener(SESSIONS, change);
  window.addEventListener("storage", change);
  return () => {
    window.removeEventListener(SESSIONS, change);
    window.removeEventListener("storage", change);
  };
}

function endExample(viewer: number, id: string) {
  const ends = [...new Set([...sampleEnds(), `${viewer}/${id}`])];
  if (!remember(SESSIONS, ends)) return "This browser couldn’t save the change. Try again.";
  window.dispatchEvent(new Event(SESSIONS));
  return true;
}

export function useSessions(app: AccountApp) {
  const { store, state } = useStore(app);
  const shown = useOnScreen();
  const ended = useSyncExternalStore(
    store ? never : watchEnds,
    () => (store ? "" : sampleEnds().join(",")),
    () => "",
  );
  useEffect(() => {
    store?.clearEndError();
    void store?.loadSessions();
  }, [store]);

  const end = async (id: string) => {
    const result = store ? await store.endSession(id) : endExample(app.viewer.id, id);
    if (!accountIsCurrent(app)) return;
    if (result === true)
      app.toast(
        store
          ? "Session signed out. That device has to log in again."
          : "Example session signed out.",
        DONE,
      );
    else if (!store || !shown.current) app.toast(result);
  };
  const ids = ended.split(",");
  return {
    /** null: not loaded yet. */
    rows: store
      ? (state.sessions.value?.map((s) => sessionRow(s)) ?? null)
      : SAMPLE_SESSIONS.map((s) =>
          !s.current && ids.includes(`${app.viewer.id}/${s.id}`)
            ? { ...s, active: false, expires: "ended" }
            : s,
        ),
    error: store ? state.sessions.error : "",
    retry: () => void store?.loadSessions(),
    ending: state.ending,
    endError: state.endError,
    end,
  };
}
