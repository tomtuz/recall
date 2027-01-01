// Cards as plain text: the same course document without JSON, so formulas and code stay unescaped
// ("\frac", not "\\frac").
//   Course: Title          (also Code:, Icon:, Description:; all optional, before the first topic)
//   # Topic title          (a level-1 heading; card text only uses ## and ###)
//   Summary: …             (optional, right under the topic)
//   Q: question            (may run on over several lines)
//   A: answer              (card Markdown, any number of lines, until the next Q:, # or field)
//   Hint: …  Tags: a b  Difficulty: 1-5   (optional, after the answer; Tags: two words, b)
// Field names are read only at the start of a line and never inside a ``` code block.

import type { CardEntry, CardsDocument } from "./cardProtocol.ts";
import { readTags, writeTags } from "./tags.ts";

type TextField = "question" | "answer" | "hint";
/** A card while it is read: the answer can still be missing. */
type ReadEntry = Partial<CardEntry> & Pick<CardEntry, "question">;
type LineEntry = ReadEntry & { line: number };
interface ReadTopic<Entry> {
  title: string;
  summary?: string;
  cards: Entry[];
}
type ReadDocument = Omit<CardsDocument, "topics"> & { topics: ReadTopic<ReadEntry>[] };

const COURSE = /^(Course|Code|Icon|Description):\s*(.*)$/;
const FIELD = /^(Q|A|Hint|Tags|Difficulty|Summary):[ \t]?(.*)$/;

/** Is this text the plain card format (rather than JSON)? */
export const looksLikeCardsText = (text: unknown) =>
  typeof text === "string" && !/^\s*[{[]/.test(text) && /^(Q:|# )/m.test(text);

/** { doc, problems }: doc is a recall.cards v1 document; problems name their line. */
export function readCardsText(text: unknown) {
  const problems: string[] = [];
  const lines = String(text).replace(/\r\n?/g, "\n").split("\n");
  const course: Record<string, string | undefined> = {};
  const topics: ReadTopic<LineEntry>[] = [];
  let topic: ReadTopic<LineEntry> | null = null;
  let card: ReturnType<typeof newCard> | null = null;
  let field: TextField | "topic" | null = null; // the field that further lines continue
  let fence = false;

  const close = () => {
    if (!card) return;
    const { entry } = card;
    for (const key of ["question", "answer", "hint"] as const) {
      const value = entry[key];
      if (value !== undefined) entry[key] = value.replace(/^\n+|\s+$/g, "");
    }
    topic?.cards.push(entry);
    card = null;
  };

  lines.forEach((line, i) => {
    const at = `Line ${i + 1}`;
    if (fence) {
      if (/^\s*```/.test(line)) fence = false;
      if (card && field && field !== "topic") card.append(field, line);
      return;
    }
    const heading = line.match(/^# (.+)$/);
    if (heading) {
      close();
      topic = { title: heading[1].trim(), cards: [] };
      topics.push(topic);
      field = "topic";
      return;
    }
    const meta = !topic && line.match(COURSE);
    if (meta) {
      course[meta[1].toLowerCase()] = meta[2].trim();
      return;
    }
    const f = line.match(FIELD);
    if (f) {
      const [, name, rest] = f;
      if (name === "Summary") {
        if (!topic || topic.cards.length || card)
          problems.push(`${at}: "Summary:" belongs right under a topic's # heading`);
        else topic.summary = rest.trim();
        field = null;
        return;
      }
      if (name === "Q") {
        close();
        if (!topic) {
          problems.push(`${at}: a card before any topic; start with a "# Topic title" line`);
          topic = { title: "", cards: [] };
          topics.push(topic);
        }
        card = newCard(i + 1);
        card.append("question", rest);
        fence = card.opensFence(rest);
        field = "question";
        return;
      }
      if (!card) {
        problems.push(`${at}: "${name}:" outside a card; each card starts with "Q:"`);
        return;
      }
      if (name === "A") {
        if (card.entry.answer !== undefined)
          problems.push(`${at}: a second "A:" in one card; start the next card with "Q:"`);
        card.entry.answer = "";
        card.append("answer", rest);
        fence = card.opensFence(rest);
        field = "answer";
        return;
      }
      if (name === "Hint") {
        card.entry.hint = "";
        card.append("hint", rest);
        fence = card.opensFence(rest);
        field = "hint";
        return;
      }
      field = null;
      if (name === "Tags") card.entry.tags = readTags(rest);
      else if (/^\s*[1-5]\s*$/.test(rest)) card.entry.difficulty = Number(rest);
      else problems.push(`${at}: Difficulty must be a number 1 to 5`);
      return;
    }
    if (card && field && field !== "topic") {
      if (/^\s*```/.test(line)) fence = true;
      card.append(field, line);
    } else if (line.trim()) {
      problems.push(
        `${at}: text outside a card ("${line.trim().slice(0, 40)}"); cards start with "Q:" and "A:"`,
      );
    }
  });
  close();
  if (fence) problems.push("The text ends inside a ``` code block; close it with ```");
  for (const [topicIndex, currentTopic] of topics.entries()) {
    for (const [cardIndex, currentCard] of currentTopic.cards.entries()) {
      if (currentCard.answer === undefined)
        problems.push(
          `Line ${currentCard.line}: topic ${topicIndex + 1}, card ${cardIndex + 1} has no "A:" answer`,
        );
    }
  }
  const doc: ReadDocument = {
    format: "recall.cards",
    version: 1,
    topics: topics.map(({ title, summary, cards }) => ({
      title,
      ...(summary ? { summary } : {}),
      cards: cards.map(({ line, ...rest }) => rest),
    })),
  };
  if (course.course || course.code || course.icon || course.description) {
    doc.course = {
      title: course.course ?? "",
      ...(course.code ? { code: course.code } : {}),
      ...(course.description ? { description: course.description } : {}),
      ...(course.icon ? { icon: course.icon } : {}),
    };
  }
  return { doc, lines: topics.map((t) => t.cards.map((c) => c.line)), problems };
}

function newCard(line: number) {
  const entry: LineEntry = { line, question: "" };
  return {
    entry,
    // a field may start with its own code fence ("A: ```js"); the caller tracks it
    opensFence: (text: string) => /^\s*```/.test(text) && !/```.*```/.test(text),
    append(key: TextField, text: string) {
      entry[key] = entry[key] === "" || entry[key] === undefined ? text : `${entry[key]}\n${text}`;
    },
  };
}

/** A document back as card text (export, and the guide's examples). */
export function writeCardsText(doc: CardsDocument) {
  const out: string[] = [];
  if (doc.course) {
    for (const [key, label] of [
      ["title", "Course"],
      ["code", "Code"],
      ["icon", "Icon"],
      ["description", "Description"],
    ] as const)
      if (doc.course[key]) out.push(`${label}: ${doc.course[key]}`);
    out.push("");
  }
  for (const topic of doc.topics ?? []) {
    out.push(`# ${topic.title}`);
    if (topic.summary) out.push(`Summary: ${topic.summary}`);
    out.push("");
    for (const card of topic.cards ?? []) {
      out.push(`Q: ${card.question}`, `A: ${card.answer}`);
      if (card.hint) out.push(`Hint: ${card.hint}`);
      if (card.tags?.length) out.push(`Tags: ${writeTags([card.tags].flat())}`);
      if (card.difficulty && card.difficulty !== 3) out.push(`Difficulty: ${card.difficulty}`);
      out.push("");
    }
  }
  return `${out.join("\n").trimEnd()}\n`;
}
