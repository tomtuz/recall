import { useLayoutEffect, useRef } from "react";

let host: HTMLElement | null = null;

/** Where Mentor.tsx draws the mentor's button on a phone. One element for the whole visit: it moves
 *  from the header that goes to the one that comes, so its picture is never loaded or drawn anew. */
export function mentorHost(): HTMLElement {
  host ??= document.createElement("span");
  host.style.display = "contents";
  return host;
}

/** The mentor's place in a page's header, beside the account; it takes no room while empty. */
export default function MentorSlot() {
  const place = useRef<HTMLSpanElement | null>(null);
  useLayoutEffect(() => {
    place.current?.append(mentorHost());
  }, []);
  return <span ref={place} data-mentor-slot="" style={{ display: "contents" }} />;
}
