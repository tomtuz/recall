// Card text to Markdown and back without a loss: what is written as plain words must come back as
// plain words ("costs $5 and $6", "1. not a list", an address with stars), so every sign Markdown
// would read is written with a backslash. `createMarkdown` is the one reader and writer: the
// editor, the study card, the tests and the import check all use it. The writing is write.ts.
import { type AnyExtension, Extension } from "@tiptap/core";
import { BlockMath, InlineMath } from "@tiptap/extension-mathematics";
import Paragraph from "@tiptap/extension-paragraph";
import { Markdown, MarkdownManager } from "@tiptap/markdown";
import { Marked, type marked as MarkedApi } from "marked";
import { type ListReader, OPTIONS, readList } from "./readList.ts";
import { BLOCK_MATH, INLINE_MATH, PLAIN_ADDRESS } from "./rules.ts";
import { BLOCKS, isInline, type MdNode, writeInline } from "./write.ts";

type MdToken = {
  type?: string;
  tokens?: MdToken[];
  items?: MdToken[];
  task?: boolean;
  checked?: boolean;
  ordered?: boolean;
  start?: number | string;
};

type CardMarkdownManager = {
  escapeMarkdownSyntax(text: string): string;
  encodeTextForMarkdown(text: string, node: MdNode, parent: MdNode | null): string;
  renderNodeToMarkdown(child: MdNode, parent?: MdNode, index?: number, ...rest: unknown[]): string;
  renderNodesWithMarkBoundaries(list: MdNode[], parent?: MdNode, ...rest: unknown[]): string;
  parseInlineTokens(tokens: MdToken[]): MdNode[];
  parseTokens(tokens: MdToken[]): MdNode[];
  parseListToken(token: MdToken): MdNode;
  parseToken(token: MdToken, ...rest: unknown[]): MdNode;
};

/** A reader of its own: on the shared one every new editor adds all its rules once more, so each
 *  opened editor would slow the next. TipTap's own rule for numbered lists is left out: it reads
 *  "a. word" as a list and splits an item's blocks; Markdown's own rule does neither. */
function ownMarked() {
  const marked = new Marked();
  const use = marked.use.bind(marked);
  marked.use = (...args) =>
    args[0]?.extensions?.[0]?.name === "orderedList" ? marked : use(...args);
  return marked as unknown as typeof MarkedApi;
}

function harden(manager: CardMarkdownManager) {
  const signs = manager.escapeMarkdownSyntax.bind(manager);
  // TipTap escapes \ ` * _ [ ] ~; cards also give a meaning to $ and == (one = at the end of
  // the words could join a mark's own)
  manager.escapeMarkdownSyntax = (text) =>
    signs(text)
      .replace(/\$/g, "\\$")
      .replace(/={2,}|^=|=$/g, (run) => run.replace(/=/g, "\\="));
  const asWords = (text: string) =>
    manager.encodeTextForMarkdown(text, { type: "text", text }, null);
  const node = manager.renderNodeToMarkdown.bind(manager);
  const block = (child: MdNode, parent?: MdNode, index?: number) =>
    manager.renderNodeToMarkdown(child, parent, index);
  manager.renderNodeToMarkdown = (child, parent, index, ...rest) =>
    Object.hasOwn(BLOCKS, child.type ?? "")
      ? BLOCKS[child.type ?? ""](child, block, parent, index, words)
      : node(child, parent, index, ...rest);
  const words = (list: MdNode[], parent?: MdNode) =>
    manager.renderNodesWithMarkBoundaries(list, parent);
  const nodes = manager.renderNodesWithMarkBoundaries.bind(manager);
  manager.renderNodesWithMarkBoundaries = (list, parent, ...rest) =>
    isInline(list)
      ? writeInline(list, asWords, parent?.type === "table")
      : nodes(list, parent, ...rest);
  manager.parseListToken = (token) => readList(manager as ListReader, token) as MdNode;
  const read = manager.parseToken.bind(manager);
  manager.parseToken = (token, ...rest) => {
    const found = read(token, ...rest);
    if (found?.type === "blockquote" && !found.content?.length)
      found.content = [{ type: "paragraph" }]; // a lone ">"
    return found;
  };
  return manager;
}

export const createMarkdown = (extensions: AnyExtension[]): MarkdownManager => {
  const manager = new MarkdownManager({
    extensions,
    markedOptions: OPTIONS,
    marked: ownMarked(),
  });
  harden(manager as unknown as CardMarkdownManager);
  return manager;
};

export const CardMarkdown = Markdown.extend({
  onBeforeCreate(event) {
    this.options.marked = ownMarked();
    this.parent?.(event);
    if (this.editor.markdown) harden(this.editor.markdown as unknown as CardMarkdownManager);
  },
}).configure({ markedOptions: OPTIONS });

const NBSP = String.fromCharCode(160);
/** A line of words that Markdown would read as a list, heading, rule, fence, indented code or
 *  the rule under a table's head. */
const plainLine = (line: string) =>
  line
    .replace(/^ {4,}/, (spaces) => NBSP.repeat(spaces.length))
    .replace(/^(\s*)([-+]|#{1,6})(?=\s|$)/, "$1\\$2")
    .replace(/^(\s*)(-[\s-]*|=+\s*)$/, "$1\\$2")
    .replace(/^(\s*\d{1,9})([.)])(?=\s|$)/, "$1\\$2")
    .replace(/^([\s|:]*[|:][\s|:]*)(-[\s|:-]*)$/, "$1\\$2")
    .replace(/^(-+[\s|:-]*[|:][\s|:-]*)$/, "\\$1")
    .replace(/^(\s*):::/, "$1\\:::");

export const CardParagraph = Paragraph.extend({
  renderMarkdown(node, helpers, context) {
    const words = this.parent?.(node, helpers, context) ?? "";
    return words === "&nbsp;" ? words : words.split("\n").map(plainLine).join("\n");
  },
});

export const CardInlineMath = InlineMath.extend({
  renderText: ({ node }) => `$${node.attrs.latex}$`,
  ...INLINE_MATH,
});

export const CardBlockMath = BlockMath.extend({
  renderText: ({ node }) => `$$${node.attrs.latex}$$`,
  ...BLOCK_MATH,
});

export const PlainAddress = Extension.create({
  name: "plainAddress",
  markdownTokenName: "plainAddress",
  ...PLAIN_ADDRESS,
});
