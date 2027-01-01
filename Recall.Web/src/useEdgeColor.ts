import { type RefObject, useEffect } from "react";
import useStudioEdge from "../design/apps/studio/src/app/useEdgeColor.ts";

// An installed app keeps the colours of the manifest it was added with: Android paints the row of its
// own buttons in them. So the page names the manifest of the theme that is open.
function appColors() {
  const scheme = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content;
  const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  const href = scheme === "dark" ? "/manifest.webmanifest" : "/manifest-day.webmanifest";
  if (link && link.getAttribute("href") !== href) link.setAttribute("href", href);
}

/** The browser's toolbar, the window and the body follow the colour Recall paints: the studio's own
 *  hook, for a page that is always shown alone. The manifest follows the scheme it names. */
export default function useEdgeColor(frame: RefObject<HTMLElement | null>) {
  useStudioEdge(frame, { hosted: true });
  useEffect(() => {
    const names = new MutationObserver(appColors);
    names.observe(document.head, { childList: true, subtree: true, attributeFilter: ["content"] });
    return () => names.disconnect();
  }, []);
}
