const LONGEST = 1500; // a card that never comes to rest waits no longer than this

/** Calls `then` once the card around `part` is the one shown and nothing on it moves any more: the
 *  time for work that would make its turning stutter. A card that waits beside it or only measures
 *  (inert) never gets there. Returns what calls it off. */
export default function atRest(part: Element | null, then: () => void): () => void {
  let off = false;
  let idle = 0;
  const card = part?.closest("[data-slot]") ?? part?.closest("article") ?? part;
  const waits = part?.closest("[inert]");
  const uncovered = new MutationObserver(() => {
    if (waits?.hasAttribute("inert")) return;
    uncovered.disconnect();
    void settle();
  });
  const turning = () =>
    (card?.getAnimations({ subtree: true }) ?? []).filter(
      (one) =>
        one.playState === "running" && Number.isFinite(one.effect?.getComputedTiming().endTime),
    );
  const settle = async () => {
    const from = performance.now();
    // the card starts to grow one picture after its answer is there
    for (let still = 0; still < 2 && performance.now() - from < LONGEST; ) {
      await new Promise(requestAnimationFrame);
      if (off) return;
      const moving = turning();
      still = moving.length ? 0 : still + 1;
      await Promise.race([
        Promise.allSettled(moving.map((one) => one.finished)),
        new Promise((done) => setTimeout(done, LONGEST)),
      ]);
      if (off) return;
    }
    const go = () => !off && then();
    idle = window.requestIdleCallback
      ? window.requestIdleCallback(go, { timeout: 500 })
      : window.setTimeout(go, 50);
  };
  if (waits) uncovered.observe(waits, { attributes: true, attributeFilter: ["inert"] });
  else void settle();
  return () => {
    off = true;
    uncovered.disconnect();
    if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
    else clearTimeout(idle);
  };
}
