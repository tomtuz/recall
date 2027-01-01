// Reads card Markdown for study view without loading TipTap, emitting the same node shapes as
// createMarkdown (shared rules in rules.ts). Rejects HTML and numeric entities for editor fallback.
import type { JSONContent, MarkdownParseHelpers, MarkdownParseResult } from "@tiptap/core";
import { Marked, type Tokens } from "marked";
import { type ListReader, type MdToken, OPTIONS, readList } from "./readList.ts";
import * as own from "./rules.ts";

type Mark = { type: string; attrs?: Record<string, unknown> };
type Parse = (token: MdToken, helpers: MarkdownParseHelpers) => MarkdownParseResult;

/** The text holds something only the editor's reader knows. */
export class NotPlainMarkdown extends Error {}

const SIGN: Record<string, string> = { lt: "<", gt: ">", quot: '"', amp: "&" };
const decode = (text: string) => text.replace(/&(lt|gt|quot|amp);/g, (_, name) => SIGN[name]);
const EMPTY = new Set(["&nbsp;", String.fromCharCode(160)]);

const mark =
  (type: string): Parse =>
  (token, h) =>
    h.applyMark(type, h.parseInline(token.tokens ?? []));

const paragraph: Parse = (token, h) => {
  const tokens = token.tokens ?? [];
  if (tokens.length === 1 && tokens[0].type === "image") return h.parseChildren([tokens[0]]);
  const content = h.parseInline(tokens);
  const [first] = tokens;
  const blank =
    tokens.length === 1 &&
    first.type === "text" &&
    (EMPTY.has(first.raw ?? "") || EMPTY.has(first.text ?? "")) &&
    content.length === 1 &&
    EMPTY.has(content[0].text ?? "");
  return h.createNode("paragraph", undefined, blank ? [] : content);
};

const code: Parse = (token, h) => {
  const fenced = /^(?:```|~~~)/.test(token.raw ?? "```") || token.codeBlockStyle === "indented";
  const words = token.text ? [h.createTextNode(token.text)] : [];
  return fenced ? h.createNode("codeBlock", { language: token.lang || null }, words) : [];
};

const PARSE: Record<string, Parse> = {
  paragraph,
  code,
  strong: mark("bold"),
  em: mark("italic"),
  del: mark("strike"),
  highlight: mark("highlight"),
  codespan: (token, h) => h.applyMark("code", [{ type: "text", text: token.text || "" }]),
  text: (token) => ({ type: "text", text: token.text || "" }),
  br: () => ({ type: "hardBreak" }),
  hr: (_, h) => h.createNode("horizontalRule"),
  heading: (token, h) =>
    h.createNode("heading", { level: token.depth || 1 }, h.parseInline(token.tokens ?? [])),
  blockquote: (token, h) => {
    const content = h.parseBlockChildren?.(token.tokens ?? []) ?? [];
    return h.createNode(
      "blockquote",
      undefined,
      content.length ? content : [{ type: "paragraph" }],
    );
  },
};
const HIGHLIGHT: own.Rule = {
  markdownTokenizer: {
    name: "highlight",
    level: "inline",
    start: (src) => src.indexOf("=="),
    tokenize(src, _tokens, lexer) {
      const m = /^==([^=]+)==/.exec(src);
      const text = m?.[1].trim();
      return m
        ? { type: "highlight", raw: m[0], text, tokens: lexer.inlineTokens(text ?? "") }
        : undefined;
    },
  },
};
// in the editor's order: the last one is asked first
const RULES: own.Rule[] = [
  HIGHLIGHT,
  own.PLAIN_ADDRESS,
  own.INLINE_MATH,
  own.BLOCK_MATH,
  own.IMAGE_ROW,
  own.VIDEO_EMBED,
  own.ALIGN_BLOCK,
  own.CARD_SPAN,
];
for (const { markdownTokenizer: { name } = { name: "table" }, parseMarkdown } of [
  ...RULES,
  own.TABLE,
])
  if (parseMarkdown) PARSE[name] = parseMarkdown as Parse;

function lexerOf() {
  const marked = new Marked();
  marked.setOptions(OPTIONS);
  for (const { markdownTokenizer } of RULES) {
    if (!markdownTokenizer) continue;
    const { name, level = "inline", start, tokenize } = markdownTokenizer;
    marked.use({
      extensions: [
        {
          name,
          level,
          start: start as (src: string) => number,
          tokenizer(src, tokens) {
            const found = tokenize(src, tokens as MdToken[], {
              inlineTokens: (text: string) => this.lexer.inlineTokens(text) as MdToken[],
              blockTokens: (text: string) => this.lexer.blockTokens(text) as MdToken[],
            }) as MdToken | undefined;
            if (!found?.type) return undefined;
            return { ...found, raw: found.raw || "", tokens: found.tokens ?? [] } as Tokens.Generic;
          },
          childTokens: [],
        },
      ],
    });
  }
  return () => new marked.Lexer(marked.defaults);
}

const isMark = (
  found: MarkdownParseResult,
): found is Extract<MarkdownParseResult, { mark: string }> =>
  Boolean(found) && typeof found === "object" && "mark" in found;
const listed = (found: MarkdownParseResult): JSONContent[] => {
  if (!found) return [];
  if (isMark(found)) return found.content;
  return Array.isArray(found) ? found : [found];
};

const withMark = (content: JSONContent[], added: Mark): JSONContent[] =>
  content.map((node) =>
    node.type === "text"
      ? { ...node, marks: [...(node.marks ?? []), added] }
      : { ...node, content: node.content && withMark(node.content, added) },
  );

const key = ({ type, attrs }: Mark) => JSON.stringify([type, attrs?.font, attrs?.size]);
const sameMarks = (a: Mark[] = [], b: Mark[] = []) =>
  a.map(key).sort().join() === b.map(key).sort().join();

function inline(tokens: MdToken[]): JSONContent[] {
  const out: JSONContent[] = [];
  for (const token of tokens) {
    const { type, text = "" } = token;
    if (type === "html") throw new NotPlainMarkdown();
    if (type === "text") out.push({ type: "text", text: decode(text) });
    else if (type === "escape") out.push({ type: "text", text });
    else if (type && PARSE[type]) {
      const found = PARSE[type](token, HELPERS);
      if (isMark(found))
        out.push(
          ...withMark(
            found.content,
            found.attrs ? { type: found.mark, attrs: found.attrs } : { type: found.mark },
          ),
        );
      else out.push(...listed(found));
    } else if (token.tokens) out.push(...inline(token.tokens));
  }
  for (let i = out.length - 1; i > 0; i -= 1) {
    const [before, node] = [out[i - 1], out[i]];
    if (node.type !== "text" || before.type !== "text") continue;
    if (!sameMarks(node.marks as Mark[], before.marks as Mark[])) continue;
    before.text = (before.text ?? "") + (node.text ?? "");
    out.splice(i, 1);
  }
  return out;
}

/** Empty lines beyond the one that parts two blocks are empty paragraphs. */
const BLANK = /\n[^\S\n]*(?:\n[^\S\n]*)+$/;
const spaced = (tokens: MdToken[]) =>
  tokens.flatMap((token, i) => {
    if (token.type === "space" || tokens[i + 1]?.type === "space") return [token];
    const raw = token.raw ?? "";
    const [tail] = BLANK.exec(raw) ?? [];
    if (!tail) return [token];
    return [
      { ...token, raw: raw.slice(0, -tail.length) },
      { type: "space", raw: tail },
    ];
  });

function blocks(tokens: MdToken[], keepEmpty = false): JSONContent[] {
  const all = keepEmpty ? spaced(tokens) : tokens;
  const words = all.map((token, i) => (token.type === "space" ? -1 : i)).filter((i) => i >= 0);
  return all.flatMap((token, i) => {
    if (token.type !== "space") return block(token, keepEmpty);
    if (!keepEmpty) return [];
    const parts = (token.raw ?? "").replace(/\r\n/g, "\n").match(/\n\n/g)?.length ?? 0;
    const between = words.length > 0 && words[0] < i && (words.at(-1) ?? 0) > i;
    return Array.from({ length: Math.max(parts - (between ? 1 : 0), 0) }, () => ({
      type: "paragraph",
      content: [],
    }));
  });
}

function block(token: MdToken, keepEmpty = false): JSONContent[] {
  const { type } = token;
  if (!type) return [];
  if (type === "html") throw new NotPlainMarkdown();
  if (type === "list") return [readList(READER, token)];
  const found = PARSE[type] ? listed(PARSE[type](token, HELPERS)) : [];
  if (found.length) return found;
  if (type === "paragraph") return [{ type, content: inline(token.tokens ?? []) }];
  if (type === "escape") return [{ type: "text", text: token.text || "" }];
  return token.tokens ? blocks(token.tokens, keepEmpty) : [];
}

const READER: ListReader = {
  parseInlineTokens: inline,
  parseTokens: (tokens) => blocks(tokens),
};
const HELPERS = {
  parseInline: inline,
  parseChildren: (tokens) => blocks(tokens),
  parseBlockChildren: (tokens) => blocks(tokens, true),
  createTextNode: (text, marks) => ({ type: "text", text, marks: marks || undefined }),
  createNode: (type, attrs, content) => ({
    type,
    ...(attrs && Object.keys(attrs).length ? { attrs } : {}),
    content: content || undefined,
  }),
  applyMark: (type, content, attrs) => ({
    mark: type,
    content,
    attrs: attrs && Object.keys(attrs).length ? attrs : undefined,
  }),
} as MarkdownParseHelpers;

let lexer: ReturnType<typeof lexerOf> | null = null;
/** A card's text as nodes; throws NotPlainMarkdown for the texts it leaves to the editor. */
export function readCard(text: string): JSONContent[] {
  if (/&#[\dxX]/.test(text)) throw new NotPlainMarkdown();
  lexer ??= lexerOf();
  return blocks(lexer().lex(text) as MdToken[], true);
}
