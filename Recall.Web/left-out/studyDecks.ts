import type { Card, Course, Topic } from "./cardProtocol.ts";

export const studyDecks = (
  _owner: number,
): { courses: Course[]; topics: Topic[]; cards: Card[] } => ({
  courses: [],
  topics: [],
  cards: [],
});
