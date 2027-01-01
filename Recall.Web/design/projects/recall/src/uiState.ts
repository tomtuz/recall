import { useSyncExternalStore } from "react";

let openMenus = 0;
const menuListeners = new Set<() => void>();

function notifyMenus() {
  for (const tell of menuListeners) tell();
}

/** Tracks whether any popup menu (Menu or ToolMenu) is open, avoiding body:has(...) selectors. */
export function registerOpenMenu(): () => void {
  openMenus += 1;
  if (openMenus === 1) notifyMenus();
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    openMenus = Math.max(0, openMenus - 1);
    if (openMenus === 0) notifyMenus();
  };
}

const subscribeMenu = (listener: () => void) => {
  menuListeners.add(listener);
  return () => {
    menuListeners.delete(listener);
  };
};

export const useMenuOpen = (): boolean =>
  useSyncExternalStore(
    subscribeMenu,
    () => openMenus > 0,
    () => false,
  );

let mentorsMounted = 0;

/** Marks :root while a live mentor is mounted so screens.module.css avoids :root:has(...). */
export function registerMountedMentor(): () => void {
  mentorsMounted += 1;
  if (mentorsMounted === 1 && typeof document !== "undefined") {
    // studio-allow-global: undone on unmount below so screens.module.css avoids :root:has(...)
    document.documentElement.dataset.hasMentor = "";
  }
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    mentorsMounted = Math.max(0, mentorsMounted - 1);
    if (mentorsMounted === 0 && typeof document !== "undefined") {
      // studio-allow-global: cleanup for the flag set on mount above
      delete document.documentElement.dataset.hasMentor;
    }
  };
}
