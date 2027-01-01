import { describe, expect, it } from "vitest";
import { countWords, draftFrom, emptyDraft, isDirty, normalize, validate } from "../design/projects/recall/src/cardDraft.ts";
import { AI_GUIDE, cardEntry, cardsDocument, courseDocument, readDocument, toText } from "../design/projects/recall/src/cardProtocol.ts";
import { looksLikeCardsText, readCardsText, writeCardsText } from "../design/projects/recall/src/cardsMarkdown.ts";
import { mediaRefs, plainText, rowParts, texText } from "../design/projects/recall/src/cardText.ts";
import { LIMITS, parseBulk } from "../design/projects/recall/src/parseBulk.ts";

const doc = (cards, extra = {}) => ({
  format: "recall.cards",
  version: 1,
  topics: [{ title: "T", cards }],
  ...extra,
});

describe("parseBulk", () => {
  it("returns nothing for blank text", () => {
    expect(parseBulk(" \n ")).toEqual({ format: "empty", cards: [], problems: [] });
  });

  it.each(["\t", "::", " | ", " — ", " – ", " - "])("splits a line at %j", (sep) => {
    const { format, cards } = parseBulk(`What is REST?${sep}A style`);
    expect(format).toBe("lines");
    expect(cards).toEqual([{ question: "What is REST?", answer: "A style", hint: "", line: 1 }]);
  });

  it("names the line without an answer and keeps the others", () => {
    const { cards, problems } = parseBulk("a :: b\r\n\r\nno separator\r\nc :: d");
    expect(cards.map((c) => c.line)).toEqual([1, 4]);
    expect(problems).toEqual([{ line: 3, text: "needs both a question and an answer" }]);
  });

  it("reads blocks: first line the question, the rest the answer", () => {
    const { format, cards } = parseBulk("Q1\nline a\nline b\n\n\nQ2\nanswer");
    expect(format).toBe("blocks");
    expect(cards).toEqual([
      { question: "Q1", answer: "line a\nline b", hint: "", line: 1 },
      { question: "Q2", answer: "answer", hint: "", line: 6 },
    ]);
  });

  it("reads a JSON array and survives empty items", () => {
    const { format, cards, problems } = parseBulk('[{"question":"q","answer":"a","hint":"h"}, null]');
    expect(format).toBe("json");
    expect(cards).toEqual([{ question: "q", answer: "a", hint: "h", line: 1 }]);
    expect(problems).toHaveLength(1);
  });

  it("reports broken JSON", () => {
    expect(parseBulk("[{").problems[0].text).toMatch(/^JSON could not be read/);
  });

  it("accepts a question at the limit and refuses one over it", () => {
    expect(parseBulk(`${"x".repeat(LIMITS.question)}::a`).cards).toHaveLength(1);
    expect(parseBulk(`${"x".repeat(LIMITS.question + 1)}::a`).problems[0].text).toMatch(/question is over 500/);
  });

  it("reads a recall.cards document", () => {
    const { format, cards } = parseBulk(toText(doc([{ question: "q", answer: "a" }])));
    expect(format).toBe("document");
    expect(cards).toEqual([{ question: "q", answer: "a", hint: "", tags: "", difficulty: 3, line: 1 }]);
  });
});

describe("card draft", () => {
  it("keeps difficulty and tags for the next quick-add card", () => {
    expect(emptyDraft({ difficulty: 5, tags: "x" })).toMatchObject({ question: "", difficulty: 5, tags: "x" });
    expect(emptyDraft().difficulty).toBe(3);
  });

  it("trims fields and drops empty tags", () => {
    const draft = { question: " q ", answer: " a ", hint: " ", difficulty: 3, tags: " a, ,b ," };
    expect(normalize(draft)).toEqual({ question: "q", answer: "a", hint: "", difficulty: 3, tags: "a,b" });
  });

  it("is dirty only when the saved value would change", () => {
    const base = draftFrom({ question: "q", answer: "a", hint: null, difficulty: 3, tags: null });
    expect(isDirty({ ...base, question: " q " }, base)).toBe(false);
    expect(isDirty({ ...base, difficulty: 4 }, base)).toBe(true);
  });

  it("validates each field against its limit", () => {
    expect(Object.keys(validate(emptyDraft()))).toEqual(["question", "answer"]);
    const long = (n) => "x".repeat(n + 1);
    const over = {
      question: long(LIMITS.question),
      answer: long(LIMITS.answer),
      hint: long(LIMITS.hint),
      tags: long(LIMITS.tags),
      difficulty: 3,
    };
    expect(Object.keys(validate(over))).toEqual(["question", "answer", "hint", "tags"]);
    expect(validate({ ...emptyDraft(), question: "q", answer: "a" })).toEqual({});
  });

  it("counts words", () => {
    expect(countWords("  one  two\nthree ")).toBe(3);
    expect(countWords(" ")).toBe(0);
  });
});

describe("card text", () => {
  it("strips Markdown to plain words", () => {
    expect(plainText("## Title\n- **bold** and ==marked== `code`\n> [big]{.large} $x^2$")).toBe(
      "Title bold and marked code big x^2",
    );
    expect(plainText("![a cat](media/1.webp) ![](media/2.webp)")).toBe("[image: a cat] [image]");
    expect(plainText(null)).toBe("");
  });

  it("keeps underscores inside words", () => {
    expect(plainText("snake_case_name")).toBe("snake_case_name");
  });

  it.each([
    ["I_{n-1} \\cdot EF", "Iₙ₋₁ · EF"],
    ["\\frac{a+b}{2}", "(a+b)/2"],
    ["\\sqrt{x^2}", "√x²"],
    ["\\text{if } x \\le 1", "if x ≤ 1"],
    ["\\constructor", "constructor"],
  ])("shows %s as %s", (tex, text) => {
    expect(texText(tex)).toBe(text);
  });

  it("splits a row into words, code, formulas and pictures", () => {
    const parts = rowParts("Use `GET` for $x$ ![a](1) ![b](2)");
    expect(parts.map(({ kind, text }) => [kind, text])).toEqual([
      ["text", "Use"],
      ["code", "GET"],
      ["text", "for"],
      ["math", "x"],
      ["media", "2 pictures"],
    ]);
  });

  it("lists media references", () => {
    expect(mediaRefs("![a](media/1.webp) text ![](media/2.webp)")).toEqual(["media/1.webp", "media/2.webp"]);
  });
});

describe("cards as text", () => {
  const source = {
    format: "recall.cards",
    version: 1,
    course: { title: "Web", description: "Intro" },
    topics: [
      {
        title: "HTTP",
        summary: "Basics",
        cards: [
          { question: "What is\nGET?", answer: "```http\nQ: not a card\n# not a topic\n```", tags: ["a", "b"] },
          { question: "Formula?", answer: "$\\frac{1}{2}$", hint: "half", difficulty: 5 },
        ],
      },
    ],
  };

  it("survives a write and read round trip", () => {
    const { doc: read, problems } = readCardsText(writeCardsText(source));
    expect(problems).toEqual([]);
    expect(read).toEqual(source);
  });

  it("reads an older document with a course code", () => {
    const { doc: read, problems } = readCardsText("Course: Web\nCode: WEB\n\n# T\nQ: a\nA: b");
    expect(problems).toEqual([]);
    expect(read.course).toEqual({ title: "Web", code: "WEB" });
  });

  it("tells card text from JSON", () => {
    expect(looksLikeCardsText("# Topic\nQ: a")).toBe(true);
    expect(looksLikeCardsText('{"a": "\\nQ: x"}')).toBe(false);
    expect(looksLikeCardsText("just words")).toBe(false);
  });

  it.each([
    ["Q: a\nA: b", /Line 1: a card before any topic/],
    ["# T\nA: b", /Line 2: "A:" outside a card/],
    ["# T\nQ: a", /Line 2: topic 1, card 1 has no "A:" answer/],
    ["# T\nQ: a\nA: b\nA: c", /Line 4: a second "A:"/],
    ["# T\nQ: a\nA: b\nDifficulty: 9", /Line 4: Difficulty must be/],
    ["# T\nQ: a\nA: ```js\ncode", /ends inside a ``` code block/],
    ["# T\nstray", /Line 2: text outside a card/],
  ])("reports the problem in %j", (text, problem) => {
    expect(readCardsText(text).problems.join("\n")).toMatch(problem);
  });
});

describe("card document", () => {
  it("exports what a person wrote, never progress", () => {
    const card = { id: 1, question: "q", answer: "a", hint: "", tags: "#x, y", difficulty: 3, reps: 4 };
    expect(cardEntry(card)).toEqual({ question: "q", answer: "a", tags: ["x", "y"] });
  });

  it("exports a course with its topics in order", () => {
    const state = {
      courses: [{ id: 1, title: "C", code: "C1", description: "" }],
      topics: [
        { id: 11, courseId: 1, title: "second", position: 2 },
        { id: 10, courseId: 1, title: "first", position: 1 },
        { id: 12, courseId: 2, title: "other", position: 1 },
      ],
      cards: [{ topicId: 10, question: "q", answer: "a" }],
    };
    const out = courseDocument(state, 1);
    expect(out.topics.map((t) => [t.title, t.cards.length])).toEqual([["first", 1], ["second", 0]]);
    expect(readDocument(toText(out))).toMatchObject({ ok: true, course: { title: "C" }, problems: [] });
  });

  it.each([
    [{ question: "q" }, /needs both/],
    [{ question: "q", answer: "<b>x</b>" }, /raw HTML/],
    [{ question: "q", answer: "![a](b.png)" }, /images need their files/],
    [{ question: "q", answer: "a", difficulty: 2.5 }, /difficulty must be 1 to 5/],
    [{ question: "q", answer: "a", hint: "x".repeat(501) }, /hint is over 500/],
  ])("refuses card %# and says where", (card, problem) => {
    const read = readDocument(doc([{ question: "ok", answer: "ok" }, card]));
    expect(read.cards).toHaveLength(1);
    expect(read.problems[0]).toMatch(/^Topic 1, card 2/);
    expect(read.problems[0]).toMatch(problem);
  });

  it("allows HTML inside code", () => {
    expect(readDocument(doc([{ question: "q", answer: "`<b>` and\n```html\n<p>\n```" }])).problems).toEqual([]);
  });

  it("refuses another format, version or more cards than one import takes", () => {
    expect(readDocument({ format: "x", version: 2 }).problems).toHaveLength(3);
    expect(readDocument("{").ok).toBe(false);
    const cards = Array.from({ length: LIMITS.batch + 1 }, () => ({ question: "q", answer: "a" }));
    expect(readDocument(cardsDocument(cards)).ok).toBe(false);
    expect(readDocument(cardsDocument(cards.slice(1))).ok).toBe(true);
  });

  it("drops an unknown course icon with a note", () => {
    const read = readDocument(doc([], { course: { title: "C", icon: "no-such-icon" } }));
    expect(read).toMatchObject({ ok: true, course: { icon: null } });
    expect(read.problems[0]).toMatch(/no-such-icon/);
  });

  it("teaches a format its own reader accepts", () => {
    const example = AI_GUIDE.split("Example:\n")[1].split("\n\nGood cards")[0];
    const read = readDocument(example);
    expect(read.problems).toEqual([]);
    expect(read.cards).toHaveLength(1);
    expect(read.cards[0]).toMatchObject({ hint: "the tangent line", tags: "newton,roots", difficulty: 2 });
  });
});
