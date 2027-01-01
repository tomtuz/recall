import onDemand from "./onDemand.ts";

// What draws a rich card and the themes' pages that write one (TipTap): apart from the screens,
// for the shared parts use these too. Formulas (KaTeX), coloured code (highlight.js) and the
// editor's reader come only for a card that has them.
export const RichTextRendered = onDemand(() => import("./components/RichTextRendered.tsx"));
export const Formula = onDemand(() => import("./components/Formula.tsx"));
export const MovingPicture = onDemand(() => import("./components/MovingPicture.tsx"));
export const CodeBlock = onDemand(() => import("./components/CodeBlock.tsx"));
export const ReadByEditor = onDemand(() => import("./components/ReadByEditor.tsx"));
export const CardComposer = onDemand(() => import("./components/CardComposer.tsx"));
export const CardEditor = onDemand(() => import("./components/CardEditor.tsx"));
export const AddCard = onDemand(() => import("./themes/screens/AddCard.tsx"));

/** For a button that opens a part: fetches it once the button is pointed at, pressed or reached. */
export function fetchedBy(part: { preload: () => Promise<unknown> }) {
  const fetch = () => void part.preload().catch(() => {});
  return { onPointerEnter: fetch, onFocus: fetch };
}

/** Fetches what draws this text, all of it at once. */
export function warmRich(text: string) {
  const parts = [
    RichTextRendered,
    text.includes("$") && Formula,
    /```|~~~|^(?: {4}|\t)/m.test(text) && CodeBlock,
  ];
  for (const part of parts) if (part) part.preload().catch(() => {});
}
