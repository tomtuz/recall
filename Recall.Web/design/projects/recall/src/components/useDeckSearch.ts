import { useRef, useState } from "react";
import { flushSync } from "react-dom";

/** A deck window's search, which a phone keeps closed until it is asked for. `tools`: the ref of
 *  the part that holds the field. Closing it shows every card again. */
export default function useDeckSearch<T extends HTMLElement = HTMLDivElement>(clear: () => void) {
  const tools = useRef<T | null>(null);
  const [searching, setSearching] = useState(false);
  function toggle() {
    // drawn at once: a phone opens its keyboard only for a focus given within the tap
    flushSync(() => setSearching(!searching));
    if (searching) clear();
    else tools.current?.querySelector("input")?.focus();
  }
  return { tools, searching, toggle };
}
