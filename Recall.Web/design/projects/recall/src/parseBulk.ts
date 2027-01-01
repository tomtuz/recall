// Turns pasted text into cards. Accepted shapes, auto-detected:
//  1. JSON array of { question, answer, hint? }  (the existing Recall import format), or a
//     `recall.cards` document (cardProtocol.ts): all its cards, whatever topic they name
//     Copied cards (`Q: … A: …`, cardsMarkdown.ts) are read the same way
//  2. One card per line: question <sep> answer, sep = Tab | "::" | " | " | " — " | " – " | " - "
//  3. Blocks separated by a blank line: first line is the question, the rest the answer
// Returns { format, cards, problems } where problems name the source line.
import { readDocument } from "./cardProtocol.ts";

export const LIMITS = { question: 500, answer: 1000, hint: 500, tags: 200, batch: 500 };
const SEPARATORS = ["\t", "::", " | ", " — ", " – ", " - "];

export type BulkProblem = {
  line: number | null;
  text: string;
};

export type BulkCard = {
  question: string;
  answer: string;
  hint: string;
  tags?: string;
  difficulty?: number;
  line: number;
};

export type BulkResult = {
  format: "empty" | "document" | "json" | "lines" | "blocks";
  cards: BulkCard[];
  problems: BulkProblem[];
};

type RawBulkCard = {
  question?: string;
  answer?: string;
  hint?: string;
};

function check(card: RawBulkCard, line: number, problems: BulkProblem[]): BulkCard | null {
  const question = (card.question ?? "").trim();
  const answer = (card.answer ?? "").trim();
  const hint = (card.hint ?? "").trim();
  if (!question || !answer) problems.push({ line, text: `needs both a question and an answer` });
  else if (question.length > LIMITS.question)
    problems.push({ line, text: `question is over ${LIMITS.question} characters` });
  else if (answer.length > LIMITS.answer)
    problems.push({ line, text: `answer is over ${LIMITS.answer} characters` });
  else if (hint.length > LIMITS.hint)
    problems.push({ line, text: `hint is over ${LIMITS.hint} characters` });
  else return { question, answer, hint, line };
  return null;
}

function splitLine(line: string): [string, string] | null {
  for (const sep of SEPARATORS) {
    const at = line.indexOf(sep);
    if (at > 0) return [line.slice(0, at), line.slice(at + sep.length)];
  }
  return null;
}

export function parseBulk(text: string): BulkResult {
  const source = text.trim();
  const problems: BulkProblem[] = [];
  if (!source) return { format: "empty", cards: [], problems };

  const copied = /^Q:/m.test(source) && /^A:/m.test(source);
  if (copied || source.startsWith("{")) {
    const bare = source.startsWith("Q:"); // a card copied on its own names no topic
    const read = readDocument(bare ? `# Cards\n${source}` : source);
    return {
      format: "document",
      cards: read.cards.map((card, i) => ({ ...card, line: i + 1 })),
      problems: read.problems.map((text) => ({ line: null, text })),
    };
  }

  if (source.startsWith("[")) {
    try {
      const data: unknown = JSON.parse(source);
      if (!Array.isArray(data)) throw new Error("not an array");
      const cards = data
        .map((item, i) => check((item ?? {}) as RawBulkCard, i + 1, problems))
        .filter((card): card is BulkCard => Boolean(card));
      return { format: "json", cards, problems };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        format: "json",
        cards: [],
        problems: [{ line: null, text: `JSON could not be read (${message})` }],
      };
    }
  }

  const lines = source.split(/\r?\n/);
  const lineMode = lines.some((line) => line.trim() && splitLine(line));
  if (lineMode) {
    const cards: BulkCard[] = [];
    lines.forEach((raw, i) => {
      if (!raw.trim()) return;
      const parts = splitLine(raw);
      const card = check(
        parts ? { question: parts[0], answer: parts[1] } : { question: raw },
        i + 1,
        problems,
      );
      if (card) cards.push(card);
    });
    return { format: "lines", cards, problems };
  }

  const cards: BulkCard[] = [];
  let start = 0;
  let block: string[] = [];
  const flush = () => {
    if (!block.length) return;
    const card = check(
      { question: block[0], answer: block.slice(1).join("\n") },
      start + 1,
      problems,
    );
    if (card) cards.push(card);
    block = [];
  };
  lines.forEach((raw, i) => {
    if (!raw.trim()) flush();
    else {
      if (!block.length) start = i;
      block.push(raw.trim());
    }
  });
  flush();
  return { format: "blocks", cards, problems };
}
