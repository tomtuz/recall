import { useCallback, useSyncExternalStore } from "react";

// one for each query: it stays up to date itself, and a page asks for the same few on every redraw
const lists = new Map<string, MediaQueryList>();
function listOf(query: string) {
  const list = lists.get(query) ?? matchMedia(query);
  lists.set(query, list);
  return list;
}

/** Whether a media query holds now, kept up to date. */
export default function useMedia(query: string) {
  const subscribe = useCallback(
    (listener: () => void) => {
      const media = listOf(query);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => listOf(query).matches);
}
