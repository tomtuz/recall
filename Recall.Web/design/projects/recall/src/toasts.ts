// The page's notes ("Skipped", "Saved"), kept outside React's page state: a new one draws only
// the region that shows them (components/ToastRegion.tsx), never the page or the card behind it.

export type ToastOptions = {
  skipped?: boolean;
  /** hello: someone came in, and on a phone the page's bar shows it already · told: nothing was
   *  done, so it has no tick · done: it worked, which matters only where it was said */
  tone?: "hello" | "told" | "done";
  action?: { label: string; onSelect: () => void };
};

export type ToastItem = ToastOptions & {
  id: number;
  text: string;
};

/** The open card is gone from the server (deleted on another device): `toast(...CARD_GONE)`. */
export const CARD_GONE: [string, ToastOptions] = ["This card was deleted.", { tone: "told" }];

/** Something worked: `toast("Card created.", DONE)`. Gone once its page or window is left. */
export const DONE: ToastOptions = { tone: "done" };

// "Course created." is said just before its page opens: that move does not end it
const OWN_MOVE = 500; // ms

export type Toasts = ReturnType<typeof createToasts>;

export function createToasts() {
  let list: ToastItem[] = [];
  let last = 0;
  const saidAt = new Map<number, number>();
  const listeners = new Set<() => void>();
  const set = (next: ToastItem[]) => {
    if (next.length === list.length && next.every((toast, i) => toast === list[i])) return;
    list = next;
    for (const tell of listeners) tell();
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    now: () => list,
    // one after the other: the region turns the one before away; of skipped cards only the last
    add(text: string, options: ToastOptions = {}) {
      last += 1;
      if (options.tone === "done" && !options.action) saidAt.set(last, performance.now());
      const kept = list.filter((toast) => !(options.skipped && toast.skipped)).slice(-2);
      set([...kept, { id: last, text, ...options }]);
    },
    dismiss: (id: number | string) => set(list.filter((toast) => toast.id !== id)),
    /** the page or window was left, or another stands over it */
    leave() {
      const now = performance.now();
      const over = (id: number) => now - (saidAt.get(id) ?? now) > OWN_MOVE;
      set(list.filter((toast) => !over(toast.id)));
      for (const id of saidAt.keys()) if (over(id)) saidAt.delete(id);
    },
    clearSkipped: () => set(list.filter((toast) => !toast.skipped)),
  };
}
