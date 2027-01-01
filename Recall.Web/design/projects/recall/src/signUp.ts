// Whether people may make an account. The sample always lets them; an app with a server says what the
// server allows (setSignUpOpen), and while it is closed no window or setting offers it.
import { useSyncExternalStore } from "react";

let open = true;
const listeners = new Set<() => void>();

export const isSignUpOpen = (): boolean => open;

export function setSignUpOpen(next: boolean): void {
  if (next === open) return;
  open = next;
  for (const tell of listeners) tell();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useSignUpOpen = (): boolean => useSyncExternalStore(subscribe, isSignUpOpen);
