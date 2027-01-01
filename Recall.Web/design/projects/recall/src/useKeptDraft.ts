// A half-written card survives a reload, a closed window or a wrong click: it is kept in this
// browser under its own name until it is saved or thrown away.
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Draft, isDirty } from "./cardDraft.ts";
import { PageDraft } from "./pageDraft.ts";
import { fingerprint, recall, remember } from "./persist.ts";
import { useLayouts } from "./themes/layouts.ts";

const PAUSE = 300; // ms without a change before it is written down

/** `name`: whose draft (a card, or a deck's new card); `start`: what the card says when opened.
 *  A kept draft returns only while `start` is what it was, so it never hides a newer card.
 *  Returns [draft, setDraft, { restored, forget }]. */
export default function useKeptDraft(name: string | number, start: Draft) {
  const key = `draft.${name}`;
  const layouts = useLayouts();
  const sample = Boolean(layouts?.sample);
  const fields = useContext(PageDraft);
  const handoff = key.startsWith("draft.quick.") ? fields : null;
  const [base] = useState<{ start: Draft; print: string }>(() => ({
    start,
    print: fingerprint(start),
  }));
  const [restored] = useState<Draft | null>(() => {
    // A replacement frame renders before the outgoing editor flushes its pending write.
    if (handoff?.quick?.key === key) return handoff.quick.draft;
    if (sample) return null;
    const kept: { base: string; draft: Draft } | null = recall(key);
    return kept && kept.base === base.print && isDirty(kept.draft, start) ? kept.draft : null;
  });
  const [draft, setDraft] = useState(restored ?? start);
  useLayoutEffect(() => {
    if (handoff) handoff.quick = { key, draft };
  }, [handoff, key, draft]);
  const setDirty = layouts?.setDirty;
  const dirtyDraft = isDirty(draft, base.start);
  useEffect(() => {
    setDirty?.(dirtyDraft);
    return () => setDirty?.(false);
  }, [dirtyDraft, setDirty]);
  const pending = useRef<Draft | null>(null);

  const write = useCallback(() => {
    const next = pending.current;
    pending.current = null;
    if (!next) return;
    const dirty = isDirty(next, base.start);
    remember(key, dirty ? { base: base.print, draft: next } : null);
  }, [key, base]);
  useEffect(() => {
    if (sample) return;
    pending.current = draft;
    const timer = setTimeout(write, PAUSE);
    return () => clearTimeout(timer);
  }, [draft, write, sample]);
  // leaving within the pause still writes it
  useEffect(() => {
    if (sample) return;
    window.addEventListener("pagehide", write);
    return () => {
      window.removeEventListener("pagehide", write);
      write();
    };
  }, [write, sample]);

  const forget = useCallback(() => {
    pending.current = null;
    if (handoff) handoff.quick = undefined;
    if (!sample) remember(key, null);
  }, [key, handoff, sample]);
  return [draft, setDraft, { restored: restored !== null, forget }] as const;
}
