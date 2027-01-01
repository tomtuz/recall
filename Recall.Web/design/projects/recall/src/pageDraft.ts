import { createContext, useContext, useLayoutEffect, useMemo, useState } from "react";
import type { Draft } from "./cardDraft.ts";
import type { CardFilterValue } from "./components/CardFilters.tsx";
import { oneHome } from "./oneHome.ts";
import type { RecallRoute } from "./route.ts";

type Fields = {
  search: string;
  tab: string;
  visibility: string;
  sort: string;
  page: number;
  filters: CardFilterValue;
  composer: boolean;
  displayName: string | null;
  quick: { key: string; draft: Draft };
};

/** Replacing the whole page frame unmounts its forms. Keep only the current visit. */
export const PageDraft = createContext<Partial<Fields> | null>(null);

export function usePageDraft(route: RecallRoute, viewer: string, displayName?: string) {
  const [reset, setReset] = useState(0);
  const tab = new URLSearchParams(route.key.split("?")[1]).get("tab");
  // The deck window opens over the same library. Keep its search when the window closes.
  const library =
    ["library", "course"].includes(route.view) || (route.view === "today" && oneHome());
  const scope = JSON.stringify([
    viewer,
    library ? "library" : route.view,
    library ? null : route.course,
    route.topic,
    route.find,
    tab,
    reset,
    route.view === "profile" ? displayName : null,
  ]);
  const draft = useMemo(() => ({ scope, fields: {} }), [scope]);
  return { fields: draft.fields, clear: () => setReset((n) => n + 1) };
}

export function usePageField<K extends keyof Fields>(
  key: K,
  initial: Fields[K] | (() => Fields[K]),
) {
  const fields = useContext(PageDraft);
  const [owner, setOwner] = useState(fields);
  const kept = fields?.[key] as Fields[K] | undefined;
  const [value, setValue] = useState<Fields[K]>(kept ?? initial);
  if (owner !== fields) {
    setOwner(fields);
    setValue(initial);
  }
  useLayoutEffect(() => {
    if (fields) fields[key] = value;
  }, [fields, key, value]);
  return [value, setValue] as const;
}
