import { useEffect, useLayoutEffect, useState } from "react";
import { go, type RecallRoute } from "./route.ts";
import type { StudySnapshot } from "./useStudySession.ts";

type Visit = Pick<RecallRoute, "course" | "looks"> & { only?: boolean } & {
  viewer: string;
  state?: StudySnapshot | null;
};

/** Somebody without an account: one public deck at a time. */
export const GUEST = "guest";
const checkpoint = "recall-lab:v1:sound-return";
const params = (hash: string) => new URLSearchParams(hash.split("?")[1]);
const oldLink = (hash: string) => params(hash).get("lab") === "sound";
const soundLink = (hash: string) => params(hash).get("view") === "sounds" || oldLink(hash);
export const openSound = () => {
  window.location.hash = "#/recall?view=sounds";
};

// Named links remount the project in Studio. In isolated mode the header reloads its
// frame too. Only the latter needs session storage, and only while opening Sound.
let current: Visit | null = null;
function restore(viewer: string): Visit | null {
  if (current?.viewer === viewer) return current;
  try {
    if (
      !soundLink(location.hash) ||
      (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming)?.type !==
        "reload"
    )
      return null;
    const saved = JSON.parse(sessionStorage.getItem(checkpoint) ?? "null");
    if (saved?.viewer === viewer && Array.isArray(saved.state?.queue)) return saved;
  } catch {
    /* Storage can be unavailable. In-page visits still preserve the provider. */
  }
  return null;
}

export function useSoundVisit(route: RecallRoute, viewer: string) {
  const [last, setLast] = useState(() => (import.meta.env.DEV && viewer ? restore(viewer) : null));
  const legacy = import.meta.env.DEV && oldLink(route.key);
  const sound = import.meta.env.DEV && (legacy || route.view === "sounds");
  const study = route.view === "study" && viewer && (viewer !== GUEST || route.course);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (study) setLast({ viewer, course: route.course, looks: route.looks, only: route.only });
    else if (!sound) setLast(null);
    if (legacy) window.location.replace("#/recall?view=sounds");
    try {
      sessionStorage.removeItem(checkpoint);
    } catch {
      /* No checkpoint to clear. */
    }
  }, [legacy, route, sound, study, viewer]);
  const resume =
    last?.viewer === viewer && last?.course === route.course && !last.only === !route.only
      ? last?.state
      : null;
  const visit = study
    ? { viewer, course: route.course, looks: route.looks, only: route.only, state: resume }
    : sound && viewer && last?.viewer === viewer
      ? last
      : null;
  const exit = () =>
    visit
      ? go("study", { ...visit.looks, course: visit.course, only: visit.only ? "look" : null })
      : go("today");
  return { sound, visit, exit };
}

export function useSoundCheckpoint(visit: Visit | null, state: StudySnapshot) {
  useLayoutEffect(() => {
    if (!import.meta.env.DEV || !visit) return;
    const { course, looks, only, viewer } = visit;
    current = { course, looks, only, viewer, state };
    const save = () => {
      if (!soundLink(location.hash)) return;
      try {
        sessionStorage.setItem(checkpoint, JSON.stringify(current));
      } catch {
        /* A full reload without storage starts a fresh session. */
      }
    };
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("pagehide", save);
      if (!soundLink(location.hash) && params(location.hash).get("view") !== "study")
        current = null;
    };
  }, [visit, state]);
}
