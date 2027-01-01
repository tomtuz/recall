// Clues for the card being studied, from vague to near, none of which says the answer. All of
// them come from the learner's own cards. A model or a web search could later answer with the
// same list of lines; it gets the question and answer and the same rule: never the answer.

import type { Card, State } from "./cardProtocol.ts";
import { plainText } from "./cardText.ts";

const WORD = /[\p{L}\p{N}]+/gu;
const words = (text: string): string[] => text.match(WORD) ?? [];
const tagsOf = (card: Card) => (card.tags ?? "").split(",").filter(Boolean);
const clean = (text: string) => text.toLocaleLowerCase();

/** Would this line give the answer away? True when it holds most of the answer's longer words. */
export function tells(line: string, answer: string) {
  const said = new Set(words(clean(line)));
  const key = words(clean(answer)).filter((word) => word.length > 3 || /\d/.test(word));
  return key.length > 0 && key.filter((word) => said.has(word)).length / key.length > 0.5;
}

/** A card this learner already knows on the same matter: remembering one leads to the other. */
function neighbour(state: State, card: Card) {
  const tags = new Set(tagsOf(card));
  const courseOf = new Map(state.topics.map((topic) => [topic.id, topic.courseId]));
  const course = courseOf.get(card.topicId);
  const shared = (other: Card) =>
    tagsOf(other).filter((tag) => tags.has(tag)).length + (other.topicId === card.topicId ? 1 : 0);
  let best: Card | undefined;
  let most = 0;
  for (const other of state.cards) {
    if (other.id === card.id || other.state !== "Review") continue;
    if (courseOf.get(other.topicId) !== course) continue;
    const common = shared(other);
    if (common <= most || plainText(other.question).length > 80) continue;
    [best, most] = [other, common];
  }
  return best && plainText(best.question);
}

function shape(answer: string) {
  const all = words(answer);
  const [first] = all;
  if (!first) return "The answer is not in words: think of the picture.";
  const letter = `“${first[0].toLocaleUpperCase()}”`;
  if (all.length === 1)
    return `One word, ${first.length} ${first.length === 1 ? "letter" : "letters"}, and it begins with ${letter}.`;
  const size =
    all.length < 6 ? `${all.length} words` : all.length < 16 ? "One sentence" : "A few lines";
  return `${size}, and the first word begins with ${letter}.`;
}

/** The longest word of the answer that its question does not have, with most letters covered. */
function covered(card: Card, answer: string) {
  const asked = new Set(words(clean(plainText(card.question))));
  const all = words(answer);
  if (all.length < 4) return null;
  const [key] = all
    .filter((word) => word.length > 5 && !asked.has(clean(word)))
    .toSorted((a, b) => b.length - a.length);
  return key && `One word in it: ${key[0]}${" ·".repeat(key.length - 2)} ${key.at(-1)}`;
}

export function cluesFor(state: State, id: number): string[] {
  const card = state.cards.find((c) => c.id === id);
  if (!card) return [];
  const answer = plainText(card.answer);
  const hint = plainText(card.hint);
  const near = neighbour(state, card);
  return [
    hint && `Your own hint: ${hint}`,
    near && `You already know its neighbour: “${near}” Start from there.`,
    shape(answer),
    covered(card, answer),
  ].filter((line): line is string => Boolean(line) && !tells(line ?? "", answer));
}
