import { useLayoutEffect } from "react";

/** Marks the body while the page waits for a new log-in: host.css then hides all but that window. */
export default function useSigningIn(waits: boolean) {
  useLayoutEffect(() => {
    document.body.toggleAttribute("data-signing-in", waits);
    return () => document.body.removeAttribute("data-signing-in");
  }, [waits]);
}
