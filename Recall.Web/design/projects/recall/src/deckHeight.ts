// One height for all cards of a session. Only sums, all in px: DeckSize.tsx reads the sizes.

const FEW = 0.15; // so many of the cards may be taller than the rest
const FAR = 1.15; // and are left out when they are that much taller

/** The height at which every card shows its whole answer, never more than the room. A few cards far
 *  longer than the others do not count: they grow alone when their turn comes. */
export default function deckHeight(heights: number[], room: number): number {
  const sorted = heights.filter((one) => one > 0).toSorted((a, b) => a - b);
  if (!sorted.length) return 0;
  const most = sorted[sorted.length - 1];
  const usual = sorted[Math.ceil(sorted.length * (1 - FEW)) - 1];
  return Math.min(Math.ceil(most > usual * FAR ? usual : most), Math.floor(room));
}
