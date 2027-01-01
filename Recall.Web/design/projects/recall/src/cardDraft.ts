// The editable five-field card draft, shared by quick add and the full editor.
// Mirrors the API write body exactly: question, answer, hint, difficulty, tags.

import type { Card } from "./cardProtocol.ts";
import { LIMITS } from "./parseBulk.ts";

export type Draft = Pick<Card, "question" | "answer" | "hint" | "difficulty" | "tags">;
type DraftErrors = Partial<Record<keyof Draft, string>>;

/** The form after `sent` was stored: `next`, with what was written while the answer was on its way. */
export const keepWritten = (now: Draft, sent: Draft, next: Draft): Draft => ({
  ...next,
  ...(now.question !== sent.question && { question: now.question }),
  ...(now.answer !== sent.answer && { answer: now.answer }),
});

export const emptyDraft = (keep: Partial<Pick<Draft, "difficulty" | "tags">> = {}): Draft => ({
  question: "",
  answer: "",
  hint: "",
  difficulty: keep.difficulty ?? 3,
  tags: keep.tags ?? "",
});

export const draftFrom = (card: Draft): Draft => ({
  question: card.question,
  answer: card.answer,
  hint: card.hint ?? "",
  difficulty: card.difficulty,
  tags: card.tags ?? "",
});

export const normalize = (d: Draft): Draft => ({
  question: d.question.trim(),
  answer: d.answer.trim(),
  hint: d.hint.trim(),
  difficulty: d.difficulty,
  tags: d.tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .join(","),
});

export const isDirty = (draft: Draft, baseline: Draft) =>
  JSON.stringify(normalize(draft)) !== JSON.stringify(normalize(baseline));

/** What an editor changed in the card it opened. Only that is saved: somebody else may have changed
 *  the rest meanwhile. */
export function changedFrom(opened: Draft, draft: Draft): Partial<Draft> {
  const before = normalize(draftFrom(opened));
  return Object.fromEntries(
    Object.entries(normalize(draft)).filter(
      ([name, value]) => value !== before[name as keyof Draft],
    ),
  );
}

/** Field errors in tab/reading order; empty object means valid. */
export function validate(draft: Draft): DraftErrors {
  const d = normalize(draft);
  const errors: DraftErrors = {};
  if (!d.question) errors.question = "Write the question first.";
  else if (d.question.length > LIMITS.question)
    errors.question = `Keep the question under ${LIMITS.question} characters.`;
  if (!d.answer) errors.answer = "Add the answer you want to recall.";
  else if (d.answer.length > LIMITS.answer)
    errors.answer = `Keep the answer under ${LIMITS.answer} characters.`;
  if (d.hint.length > LIMITS.hint) errors.hint = `Keep the hint under ${LIMITS.hint} characters.`;
  if (d.tags.length > LIMITS.tags) errors.tags = `Tags are over ${LIMITS.tags} characters.`;
  return errors;
}

export const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
