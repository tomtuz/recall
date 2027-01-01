// On-demand facts fetched from `app.facts` (falls back to local sample facts in preview mode).
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";
import { isSample } from "./accountService.ts";
import type { Card, Course, Viewer } from "./cardProtocol.ts";
import { sampleFacts } from "./liveFactsSample.ts";

/** ISO dates; null: never. */
export type CardFacts = { dueAt: string | null; lastReviewedAt: string | null; lapses: number };
export type AccountFacts = { createdAt: string; courseCount: number };
export type TodayFacts = { review: number; fresh: number };

/** Each may be missing: its place then looks as it did without it. One that fails rejects. */
export type LiveFacts = {
  card?: (id: number) => Promise<CardFacts>;
  account?: () => Promise<AccountFacts>;
  /** Ratings this device still keeps must be sent first; when they cannot be, reject: a count
   *  without them would call cards waiting that were just studied here. */
  today?: () => Promise<TodayFacts>;
};

export type FactsApp = {
  viewer: Omit<Viewer, "key"> | null;
  state: { courses: Course[]; cards?: Card[] };
  facts?: LiveFacts | null;
};

/** Who answers: nobody for a guest, and nobody in a real app that did not say who. */
export function factsOf(app: FactsApp): LiveFacts {
  if (!app.viewer) return {};
  return app.facts ?? (isSample(app) ? sampleFacts(app) : {});
}

export type Fact<T> =
  | { state: "ready"; value: T }
  | { state: "loading" | "offline" | "failed"; value: null };

const watchOnline = (change: () => void) => {
  window.addEventListener("online", change);
  window.addEventListener("offline", change);
  return () => {
    window.removeEventListener("online", change);
    window.removeEventListener("offline", change);
  };
};
const online = () => navigator.onLine;

/** Asks once for each `key`, never while offline; an answer to an earlier key is dropped. */
export function useFact<T>(load: (() => Promise<T>) | undefined, key: string): Fact<T> {
  const [got, setGot] = useState<{ key: string; fact: Fact<T> } | null>(null);
  const connected = useSyncExternalStore(watchOnline, online, () => true);
  const known = got?.key === key ? got.fact : null;
  const asked = !!load;
  const ask = useEffectEvent(() => (known?.state === "ready" ? undefined : load?.()));
  useEffect(() => {
    if (!asked || !connected) return undefined;
    let current = true;
    const put = (fact: Fact<T>) => current && setGot({ key, fact });
    ask()?.then(
      (value) => put({ state: "ready", value }),
      () => put({ state: navigator.onLine ? "failed" : "offline", value: null }),
    );
    return () => {
      current = false;
    };
  }, [asked, connected, key]);
  if (known?.state === "ready") return known;
  if (!connected) return { state: "offline", value: null };
  return known ?? { state: "loading", value: null };
}

/** What stands in the place of a fact that is not there. */
export const FACT_WORDS = {
  loading: "…",
  offline: "You are offline",
  failed: "Did not load",
};
