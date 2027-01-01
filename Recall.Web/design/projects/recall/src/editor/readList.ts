// What the editor's reader and the study card's reader share about Markdown itself.
import type { JSONContent, MarkdownToken } from "@tiptap/core";

export type MdToken = MarkdownToken;
export type ListReader = {
  parseInlineTokens(tokens: MdToken[]): JSONContent[];
  parseTokens(tokens: MdToken[]): JSONContent[];
};

export const OPTIONS = { gfm: true, breaks: true };

/** An item's words are its first paragraph, whatever stands in it: also "- - deeper". */
export function readList(reader: ListReader, token: MdToken): JSONContent {
  const paragraph = (tokens: MdToken[]): JSONContent => ({
    type: "paragraph",
    content: reader.parseInlineTokens(tokens),
  });
  const item = ({ tokens = [], task, checked }: MdToken): JSONContent => {
    const box = task ? [{ type: "text", text: checked ? "[x] " : "[ ] " }] : [];
    const content = tokens
      .filter((t) => t.type !== "space" && t.type !== "checkbox")
      .flatMap((t) =>
        t.type === "text" || t.type === "paragraph"
          ? paragraph([...box.splice(0), ...(t.tokens ?? [t]).filter((x) => x.type !== "checkbox")])
          : reader.parseTokens([t]),
      );
    if (content[0]?.type !== "paragraph") content.unshift({ type: "paragraph", content: [] });
    return { type: "listItem", content };
  };
  const content = (token.items ?? []).map(item);
  if (!token.ordered) return { type: "bulletList", content };
  const start = Number(token.start) || 1;
  return { type: "orderedList", ...(start === 1 ? {} : { attrs: { start } }), content };
}
