// The card document format exchanged by import, export, copy and AI generation.
// Card text uses card Markdown (read plain by cardText.ts); limits follow parseBulk.ts LIMITS.

import { looksLikeCardsText, readCardsText } from "./cardsMarkdown.ts";
import { mediaRefs } from "./cardText.ts";
import { courseIcon, ICON_GROUPS } from "./courseIcons.ts";
import { LIMITS } from "./parseBulk.ts";
import { joinTags, readTags, splitTags } from "./tags.ts";

// The shapes Recall's pure modules share. State is what store.js keeps (the API's entities);
// a CardsDocument is what travels.
export interface Viewer {
  id: number;
  key: string;
  name: string;
  email: string;
  role: string;
  icon: string | null;
}
export interface Course {
  id: number;
  title: string;
  code: string;
  description: string;
  icon: string | null;
  cover?: string;
  visibility: string;
  ownerId: number;
  copiedFromId: number | null;
  createdDaysAgo: number;
  updatedAt?: number;
  /** when an administrator who is not the owner last changed it: for the owner and administrators */
  adminChangedAt?: number;
  /** made by hand to show what cards can do: marked, and first among the public courses */
  promoted?: boolean;
}
export interface Topic {
  id: number;
  courseId: number;
  title: string;
  summary: string;
  position: number;
}
export interface Card {
  id: number;
  topicId: number;
  question: string;
  answer: string;
  hint: string;
  tags: string;
  difficulty: number;
  state: string;
  dueInDays: number | null;
  nextIntervals?: Record<string, number> | null;
  intervalDays: number;
  reps: number;
}
export interface State {
  users: Viewer[];
  courses: Course[];
  topics: Topic[];
  cards: Card[];
  nextId: { course: number; topic: number; card: number };
}
export interface CardEntry {
  question: string;
  answer: string;
  hint?: string;
  tags?: string[];
  difficulty?: number;
}
export interface CardsDocument {
  format: string;
  version: number;
  course?: { title: string; code?: string; description?: string; icon?: string };
  topics: { title: string; summary?: string; cards: CardEntry[] }[];
}

export const FORMAT = "recall.cards";
export const VERSION = 1;

type Tags = string | string[] | null | undefined;
/** A card to export: one of the store, or one read from a document. */
type Written = Pick<Card, "question" | "answer"> & {
  hint?: string | null;
  tags?: Tags;
  difficulty?: number | null;
};

// a document as it arrives: any field can be missing or hold anything
type Raw<Key extends string> = Partial<Record<Key, unknown>> | null | undefined;
type RawCard = Raw<"question" | "answer" | "hint" | "tags" | "difficulty">;
type RawTopic = Raw<"title" | "summary" | "cards">;
type RawCourse = Raw<"title" | "code" | "description" | "icon">;
type RawDocument = (Raw<"format" | "version" | "topics"> & { course?: RawCourse }) | null;

type ReadCard = Pick<Card, "question" | "answer" | "hint" | "tags" | "difficulty">;
interface ReadTopic {
  title: string;
  summary: string;
  cards: ReadCard[];
}
interface ReadCourse {
  title: string;
  code: string;
  description: string;
  icon: string | null;
}
interface ReadResult {
  ok: boolean;
  course: ReadCourse | null;
  topics: ReadTopic[];
  cards: ReadCard[];
  problems: string[];
}

// code shows its text as written: `<A/>` in a code span is not HTML
const outsideCode = (text: string) => text.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");

const tagList = (tags: unknown): string[] =>
  Array.isArray(tags)
    ? tags
        .flatMap((tag) => splitTags(String(tag)))
        .map((tag) => tag.replace(/^#/, ""))
        .filter(Boolean)
    : readTags(String(tags ?? ""));

/** One card as it travels: only what a person wrote, never progress. */
export function cardEntry(card: Written): CardEntry {
  const entry: CardEntry = { question: card.question, answer: card.answer };
  if (card.hint) entry.hint = card.hint;
  const tags = tagList(Array.isArray(card.tags) ? card.tags : splitTags(card.tags ?? ""));
  if (tags.length) entry.tags = tags;
  if (card.difficulty && card.difficulty !== 3) entry.difficulty = card.difficulty;
  return entry;
}

export function courseDocument(state: State, courseId: number): CardsDocument {
  const course = state.courses.find((c) => c.id === courseId);
  if (!course) throw new Error(`No course ${courseId}`);
  const topics = state.topics
    .filter((t) => t.courseId === courseId)
    .sort((a, b) => a.position - b.position);
  return {
    format: FORMAT,
    version: VERSION,
    course: {
      title: course.title,
      code: course.code,
      description: course.description || undefined,
      icon: course.icon || undefined,
    },
    topics: topics.map((t) => ({
      title: t.title,
      summary: t.summary || undefined,
      cards: state.cards.filter((c) => c.topicId === t.id).map(cardEntry),
    })),
  };
}

export const cardsDocument = (cards: Written[], topicTitle = "Cards"): CardsDocument => ({
  format: FORMAT,
  version: VERSION,
  topics: [{ title: topicTitle, cards: cards.map(cardEntry) }],
});

export const toText = (doc: CardsDocument) => JSON.stringify(doc, null, 2);

/** Reads a document: `{ ok, course, topics, cards, problems }`. Problems name where they are
 *  ("Topic 2, card 3") so a model or a person can fix them; valid cards still count. */
export function readDocument(text: unknown, { keepLong = false } = {}): ReadResult {
  const problems: string[] = [];
  const lines: string[] = []; // card text's own problems, which name their line; they never stop a read
  let doc: RawDocument;
  if (looksLikeCardsText(text)) {
    const read = readCardsText(text);
    lines.push(...read.problems);
    doc = read.doc;
  } else {
    try {
      doc = typeof text === "string" ? JSON.parse(text) : (text as RawDocument);
    } catch (error) {
      return {
        ok: false,
        course: null,
        topics: [],
        cards: [],
        problems: [`JSON could not be read (${(error as Error).message})`],
      };
    }
  }
  if (!doc || doc.format !== FORMAT) problems.push(`"format" must be "${FORMAT}"`);
  if (doc?.version !== VERSION) problems.push(`"version" must be ${VERSION}`);
  const given = doc?.topics;
  if (!Array.isArray(given)) problems.push('"topics" must be a list');
  else if (!doc?.course && given.length === 0)
    problems.push('"topics" must list at least one topic');
  if (problems.length || !doc || !Array.isArray(given))
    return { ok: false, course: null, topics: [], cards: [], problems };

  let course: ReadCourse | null = null;
  if (doc.course) {
    const icon = courseIcon(doc.course.icon as string | null | undefined);
    const title = String(doc.course.title ?? "").trim();
    if (!title) problems.push("Course needs a title");
    else
      course = {
        title: title.slice(0, 200),
        code: String(doc.course.code ?? "")
          .trim()
          .slice(0, 30),
        description: String(doc.course.description ?? "")
          .trim()
          .slice(0, 1000),
        icon: icon?.id ?? null,
      };
    if (doc.course.icon && !icon)
      problems.push(`Course icon "${doc.course.icon}" is not one of Recall's icons (left empty)`);
  }

  const topics: ReadTopic[] = [];
  let sawCards = false;
  given.forEach((topic: RawTopic, ti) => {
    const where = `Topic ${ti + 1}`;
    const title = String(topic?.title ?? "").trim();
    if (!title) problems.push(`${where} needs a title`);
    const cards: ReadCard[] = [];
    const rawCards = topic?.cards;
    if (Array.isArray(rawCards) && rawCards.length > 0) sawCards = true;
    (Array.isArray(rawCards) ? rawCards : []).forEach((card: RawCard, ci) => {
      const at = `${where}, card ${ci + 1}`;
      const question = String(card?.question ?? "").trim();
      const answer = String(card?.answer ?? "").trim();
      const hint = String(card?.hint ?? "").trim();
      const tags = joinTags(tagList(card?.tags));
      const difficulty = card?.difficulty == null ? 3 : Number(card.difficulty);
      if (!question || !answer) {
        problems.push(`${at} needs both a question and an answer`);
        return;
      }
      if (question.length > LIMITS.question) {
        problems.push(`${at}: question is over ${LIMITS.question} characters`);
        return;
      }
      if (answer.length > LIMITS.answer && !keepLong) {
        problems.push(
          `${at}: answer is over ${LIMITS.answer} characters; shorten it or split it into two cards`,
        );
        return;
      }
      if (hint.length > LIMITS.hint) {
        problems.push(`${at}: hint is over ${LIMITS.hint} characters`);
        return;
      }
      if (tags.length > LIMITS.tags) {
        problems.push(`${at}: tags are over ${LIMITS.tags} characters`);
        return;
      }
      if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
        problems.push(`${at}: difficulty must be 1 to 5`);
        return;
      }
      if (/<\/?[a-z][^>]*>/i.test(outsideCode(`${question}\n${answer}`))) {
        problems.push(`${at}: raw HTML is not card text; use card Markdown`);
        return;
      }
      if (mediaRefs(`${question}\n${answer}`).length) {
        problems.push(`${at}: images need their files; add them in the editor after import`);
        return;
      }
      cards.push({ question, answer, hint, tags, difficulty });
    });
    if (title)
      topics.push({
        title: title.slice(0, 200),
        summary: String(topic?.summary ?? "")
          .trim()
          .slice(0, 500),
        cards,
      });
  });
  const cards = topics.flatMap((t) => t.cards);
  if (cards.length > LIMITS.batch)
    problems.push(`${cards.length} cards is over the ${LIMITS.batch} per import`);
  return {
    ok:
      (topics.length > 0 || Boolean(course)) &&
      cards.length <= LIMITS.batch &&
      (!sawCards || cards.length > 0),
    course,
    topics,
    cards,
    problems: [...lines, ...problems],
  };
}

/** Format guide copied by "Copy AI guide" so a model produces cards Recall accepts. */
export const AI_GUIDE = `You write flashcards for Recall. Answer with the cards as text in this format, and nothing else.

Course: <title>
Code: <SHORT-1>
Icon: <optional icon id, from the list at the end>
Description: <one sentence>

# <Topic title>
Summary: <optional, one line>

Q: <the question>
A: <the answer: card Markdown, any number of lines, up to the next "Q:" or "# " line>
Hint: <optional, one short line>
Tags: <optional words, separated by spaces>
Difficulty: <optional, 1 (easy) to 5 (hard); 3 when left out>

Adding cards to an existing course: leave out the Course, Code, Icon and Description lines, and copy each topic title exactly from the course you were given; any other title makes a new topic.

Card Markdown (in questions, answers and hints):
- **bold** for the key term, *italic*, ==highlight==, \`inline code\`
- formulas are LaTeX exactly as in a .tex file, never escaped: $x^2$ inline, on one line; a display formula has $$ alone on the line above it and below it:
$$
x_{k+1} = x_k - \\frac{f(x_k)}{f'(x_k)}
$$
- not \\( \\), not \\[ \\], and not $$…$$ inside a sentence; a literal dollar sign is \\$; words inside a formula go in \\text{…}
- code: a fenced block with its language (\`\`\`python, \`\`\`http, \`\`\`json, \`\`\`jsx), the code exactly as written
- lists "- " or "1. ", quotes "> ", "## Heading", "### Subheading", a divider "---"
- centred lines: a block "::: center" … ":::" (also right, justify); [text]{.serif}, [text]{.large}, [text]{.small}
- one line break = a new line; a blank line = a new paragraph
No HTML outside code, no links, no images.

Example:
# Newton's method
Q: What is the **Newton update** for $f(x)=0$?
A: Move to where the tangent crosses zero:
$$
x_{k+1} = x_k - \\frac{f(x_k)}{f'(x_k)}
$$
- $x_k$ — the current approximation
- $f'(x_k)$ — the derivative there; it must not be $0$
Hint: the tangent line
Tags: newton roots
Difficulty: 2

Good cards ask one thing. The answer leads with the direct answer, stays short (about 60 words besides its formula and code), and a bigger topic becomes several cards.
Limits: question 500, answer 1000, hint 500, tags 200 characters; at most 500 cards.

JSON is accepted too: {"format":"recall.cards","version":1,"course":{"title":…},"topics":[{"title":…,"cards":[{"question":…,"answer":…}]}]}. In JSON every backslash is doubled ("\\\\frac"), so text is the safer form.
Icon ids: ${ICON_GROUPS.flatMap((group) => group.icons.map((icon) => icon.id)).join(", ")}.`;
