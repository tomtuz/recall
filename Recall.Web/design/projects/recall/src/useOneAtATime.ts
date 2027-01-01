import { useCallback, useRef, useState } from "react";

/** Runs one piece of work at a time. A second press meets the first one still running and does
 *  nothing: `run` then gives undefined. `busy` is for the button. */
export default function useOneAtATime() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <T>(work: () => Promise<T> | T): Promise<T | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    try {
      return await work();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, run };
}
