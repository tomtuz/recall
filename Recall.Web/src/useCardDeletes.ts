// A deleted card leaves the screen at once; the server hears of it when its Undo note is gone, or
// when the page is left.
import { useCallback, useEffect, useRef, useState } from "react";
import * as Api from "./api.ts";
import { failure } from "./failure.ts";
import { type Change, cardDeleted } from "./libraryChanges.ts";
import type { ToastOptions } from "./toasts.ts";

const UNDO_MS = 9000; // as long as the design shows a note with an action
type Pending = { owner: number; timer: ReturnType<typeof setTimeout>; sent?: Promise<boolean> };

export function useCardDeletes(
  toast: (text: string, options?: ToastOptions) => void,
  reload: () => Promise<unknown>,
  accept: (owner: number, change: Change) => boolean,
) {
  const [hidden, setHidden] = useState<ReadonlySet<number>>(() => new Set());
  const waiting = useRef(new Map<number, Pending>());
  const show = useCallback(
    (id: number) => setHidden((ids) => new Set([...ids].filter((other) => other !== id))),
    [],
  );

  const send = useCallback(
    async (id: number): Promise<boolean> => {
      const item = waiting.current.get(id);
      if (!item) return true;
      if (item.owner !== Api.getCurrentUser()?.id) return false;
      if (item.sent) return item.sent;
      clearTimeout(item.timer);
      item.sent = (async () => {
        let removed = true;
        let told = false; // by somebody else before: what else has changed?
        try {
          await Api.api.deleteCard(id);
          told = true;
        } catch (error) {
          removed = error instanceof Api.ApiError && error.status === 404;
          if (!removed && waiting.current.get(id) === item)
            toast(failure(error, "The card could not be deleted."));
        }
        if (waiting.current.get(id) !== item) return false;
        if (!told || !accept(item.owner, cardDeleted(id))) await reload();
        if (waiting.current.get(id) !== item) return false;
        waiting.current.delete(id);
        show(id);
        return removed;
      })();
      return item.sent;
    },
    [accept, reload, show, toast],
  );

  /** What waits, now: all of it before another account takes the page over, or only `ids`. */
  const flush = useCallback(
    async (ids?: number[]) => {
      const results = await Promise.all((ids ?? [...waiting.current.keys()]).map(send));
      return results.every(Boolean);
    },
    [send],
  );
  useEffect(() => {
    const stop = Api.onSessionChange((user) => {
      for (const [id, item] of waiting.current) {
        if (item.owner === user?.id) continue;
        clearTimeout(item.timer);
        waiting.current.delete(id);
        show(id);
      }
    });
    const leave = () => void flush();
    const hide = () => document.visibilityState === "hidden" && leave();
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      stop();
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [flush, show]);

  const remove = useCallback(
    (id: number) => {
      const owner = Api.getCurrentUser()?.id;
      if (owner === undefined || waiting.current.has(id)) return;
      setHidden((ids) => new Set(ids).add(id));
      const item = { owner, timer: setTimeout(() => void send(id), UNDO_MS) };
      waiting.current.set(id, item);
      toast("Card deleted.", {
        action: {
          label: "Undo",
          onSelect: () => {
            const current = waiting.current.get(id);
            if (current !== item || current.sent) {
              toast("Too late to undo this deletion.", { tone: "told" });
              return;
            }
            clearTimeout(current.timer);
            waiting.current.delete(id);
            show(id);
          },
        },
      });
    },
    [send, show, toast],
  );
  return { hidden, remove, flush };
}
