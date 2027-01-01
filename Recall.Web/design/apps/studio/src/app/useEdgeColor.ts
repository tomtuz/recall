import { type RefObject, useEffect } from "react";

const LAB = { color: "#f4f0e6", scheme: "light" }; // index.html's own theme-color and scheme

function meta(name: string) {
  let tag = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.name = name;
    document.head.append(tag);
  }
  return tag;
}

const visible = (color: string) =>
  color && color !== "transparent" && !/rgba\(.*,\s*0\)$/.test(color);

// the first painted background at the top of the page: Recall's theme root, a site's body…
function edgeOf(frame: HTMLElement) {
  let level = [...frame.children];
  for (let depth = 0; depth < 3 && level.length; depth += 1) {
    const painted = level.find((el) => visible(getComputedStyle(el).backgroundColor));
    if (painted) return getComputedStyle(painted).backgroundColor;
    level = level.flatMap((el) => [...el.children]);
  }
  return "#ffffff";
}

function isDark(color: string) {
  const [r, g, b] = (color.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  return r != null && 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}

/** Phone browsers tint their toolbars from theme-color and the page background. While a site
 *  is shown, both follow the colour the site paints (its dark theme too), so nothing light
 *  shows around a dark page when it scrolls; `--site-edge` lets the frame match. */
export default function useEdgeColor(
  frameRef: RefObject<HTMLElement | null>,
  { hosted }: { hosted: boolean },
) {
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const root = document.documentElement;
    let timer = 0;
    let lastColor: string | null = null;
    let lastHosted: boolean | null = null;
    const apply = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const color = edgeOf(frame);
        if (color === lastColor && hosted === lastHosted) return;
        lastColor = color;
        lastHosted = hosted;
        frame.style.setProperty("--site-edge", color);
        // with the lab header on screen the window (and body, which the lab chrome sits on)
        // stays the lab's; focus and native views hand both to the page
        root.style.backgroundColor = hosted ? color : "";
        document.body.style.background = hosted ? color : "";
        meta("theme-color").content = hosted ? color : LAB.color;
        meta("color-scheme").content = hosted && isDark(color) ? "dark" : LAB.scheme;
      }, 0);
    };
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.propertyName === "background-color") apply();
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(frame, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-theme", "data-dark", "data-palette"],
    });
    // a page loaded on demand replaces the frame's (empty) child when it arrives
    const arrival = new MutationObserver(apply);
    arrival.observe(frame, { childList: true });
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    scheme.addEventListener("change", apply);
    frame.addEventListener("transitionend", onTransitionEnd);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      arrival.disconnect();
      scheme.removeEventListener("change", apply);
      frame.removeEventListener("transitionend", onTransitionEnd);
      frame.style.removeProperty("--site-edge");
      root.style.backgroundColor = "";
      document.body.style.background = "";
      meta("theme-color").content = LAB.color;
      meta("color-scheme").content = LAB.scheme;
    };
  }, [frameRef, hosted]);
}
