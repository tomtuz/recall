import { type RefObject, useLayoutEffect } from "react";

// Measure all tracks before changing any masks, so adjacent controls do not repeatedly
// invalidate each other's layout during the same frame.
const pendingTracks = new Set<HTMLElement>();
const owners = new WeakMap<Element, HTMLElement>();
let resizeObserver: ResizeObserver | undefined;
let pendingFrame = 0;
function measureTracks(tracks: HTMLElement[]) {
  const measurements = tracks.map((element) => {
    const start = element.scrollLeft > 1;
    const end = element.scrollLeft < element.scrollWidth - element.clientWidth - 1;
    return [element, start && end ? "both" : start ? "start" : end ? "end" : "none"] as const;
  });
  for (const [element, value] of measurements) {
    if (element.dataset.more !== value) element.dataset.more = value;
  }
}

function scheduleTrack(track: HTMLElement) {
  pendingTracks.add(track);
  if (pendingFrame) return;
  pendingFrame = requestAnimationFrame(() => {
    pendingFrame = 0;
    const tracks = [...pendingTracks];
    pendingTracks.clear();
    measureTracks(tracks);
  });
}

function sharedObserver() {
  if (typeof ResizeObserver === "undefined") return null;
  resizeObserver ??= new ResizeObserver((entries) => {
    const tracks = [
      ...new Set(entries.map((entry) => owners.get(entry.target)).filter((track) => !!track)),
    ];
    tracks.forEach((track) => {
      pendingTracks.delete(track);
    });
    measureTracks(tracks);
  });
  return resizeObserver;
}

/** Marks the ends of a sideways scroller that hide something (`data-more`), for the edge fade. An observer,
 *  not a scroll-driven animation: tools that finish every animation would freeze that one. */
export default function useHiddenEnds(ref: RefObject<HTMLElement | null>, count: number) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: A child-count change intentionally reconnects observation to newly added or removed options.
  useLayoutEffect(() => {
    const track = ref.current;
    if (!track) return undefined;
    const update = () => scheduleTrack(track);
    const observer = sharedObserver();
    const nodes = [track, ...track.children];
    nodes.forEach((node) => {
      owners.set(node, track);
      observer?.observe(node);
    });
    if (!observer || document.visibilityState !== "visible") measureTracks([track]);
    track.addEventListener("scroll", update, { passive: true });
    if (!observer) window.addEventListener("resize", update);
    return () => {
      nodes.forEach((node) => {
        observer?.unobserve(node);
        owners.delete(node);
      });
      track.removeEventListener("scroll", update);
      if (!observer) window.removeEventListener("resize", update);
      pendingTracks.delete(track);
    };
  }, [ref, count]);
}
