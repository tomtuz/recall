// A card on the clipboard: `Q: … A: …` as words (an empty card, "Paste many" and chats read it)
// and formatted for documents and mail.
import { getSchema } from "@tiptap/core";
import { DOMSerializer, Node } from "@tiptap/pm/model";
import { cardExtensions, cardMarkdown } from "../richSchema.ts";

export type CopyCardData = { question: string; answer: string };

let tools: {
  schema: ReturnType<typeof getSchema>;
  reader: ReturnType<typeof cardMarkdown>;
} | null = null;
function toHtml(markdown: string) {
  tools ??= { schema: getSchema(cardExtensions()), reader: cardMarkdown() };
  const { schema, reader } = tools;
  const box = document.createElement("div");
  const doc = Node.fromJSON(schema, reader.parse(markdown));
  box.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));
  // a document has no KaTeX: the formula's own text is better than an empty place
  for (const el of box.querySelectorAll<HTMLElement>("[data-latex]"))
    el.textContent = el.dataset.latex ?? null;
  for (const el of box.querySelectorAll<HTMLElement>("[data-video]"))
    el.textContent = el.dataset.video ?? null;
  return box.innerHTML;
}

export const cardText = ({ question, answer }: CopyCardData) =>
  `Q: ${question.trim()}\nA: ${answer.trim()}\n`;

/** Copies the card; false when the browser refuses. */
export async function copyCard(card: CopyCardData): Promise<boolean> {
  const text = cardText(card);
  try {
    const html = `<div><p><strong>Question</strong></p>${toHtml(card.question)}<p><strong>Answer</strong></p>${toHtml(card.answer)}</div>`;
    const as = (type: string, data: string) => [type, new Blob([data], { type })];
    await navigator.clipboard.write([
      new ClipboardItem(Object.fromEntries([as("text/plain", text), as("text/html", html)])),
    ]);
    return true;
  } catch {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
}
