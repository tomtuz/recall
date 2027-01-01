// How the card's own blocks and words are read from Markdown: one place for the editor's nodes
// (richSchema.ts, markdown.ts, table.ts, video.ts) and the study card's reader (reader.ts).
// Nothing of TipTap may be imported here but types: a card that is only read must not fetch it.
import type {
  MarkdownParseHelpers,
  MarkdownToken,
  MarkdownTokenizer,
  NodeConfig,
} from "@tiptap/core";
import { imagesIn } from "../cardText.ts";
import { INLINE, pastCode, readSpan } from "./span.ts";
import { cleanTitle, readVideo, videoLink } from "./videoAddress.ts";

type Read = (
  token: MarkdownToken,
  helpers: MarkdownParseHelpers,
) => ReturnType<NonNullable<NodeConfig["parseMarkdown"]>>;
export type Rule = { markdownTokenizer?: MarkdownTokenizer; parseMarkdown?: Read };

// A formula never loads, links or grows without end, whatever its text asks for.
export const KATEX = { throwOnError: false, trust: false, maxSize: 20, maxExpand: 300 };

export const ALIGNS = ["left", "center", "right"];
export const SIZES = ["s", "m", "l"];

const ROW = /^::: ?images((?:[ \t]+[a-z]+)*)[ \t]*\n([\s\S]*?)\n:::[ \t]*(?:\n+|$)/;
const BARE = /^(?:[ \t]*(?:!\[[^\]\n]*\]\([^)\s]+\)[ \t]*)+(?:\n|$))+\n*/;
export const IMAGE_ROW: Rule = {
  markdownTokenizer: {
    name: "imageRow",
    level: "block",
    start: (src: string) => {
      const m = /(\n)(::: ?images|[ \t]*!\[)/.exec(src);
      return m ? m.index + m[1].length : -1;
    },
    tokenize(src: string) {
      const row = ROW.exec(src);
      if (row) {
        const words = row[1].trim().split(/\s+/);
        return {
          type: "imageRow",
          raw: row[0],
          align: ALIGNS.find((a) => words.includes(a)) ?? "center",
          size: SIZES.find((s) => words.includes(s)) ?? "m",
          images: imagesIn(row[2]),
        };
      }
      const bare = BARE.exec(src);
      return bare
        ? { type: "imageRow", raw: bare[0], align: "center", size: "m", images: imagesIn(bare[0]) }
        : undefined;
    },
  },
  parseMarkdown: (token) => ({
    type: "imageRow",
    attrs: { align: token.align, size: token.size, images: token.images },
  }),
};

const VIDEO = /^::: ?video([^\n]*)\n[ \t]*(\S+)[ \t]*\n:::[ \t]*(?:\n+|$)/;
export const VIDEO_EMBED: Rule = {
  markdownTokenizer: {
    name: "videoEmbed",
    level: "block",
    start: (src) => {
      const m = /(\n)::: ?video/.exec(src);
      return m ? m.index + m[1].length : -1;
    },
    tokenize(src) {
      const m = VIDEO.exec(src);
      const video = m && readVideo(m[2]);
      return video
        ? { type: "videoEmbed", raw: m[0], src: videoLink(video), title: cleanTitle(m[1]) }
        : undefined;
    },
  },
  parseMarkdown: (token) => ({
    type: "videoEmbed",
    attrs: { src: token.src, title: token.title },
  }),
};

export const TEXT_ALIGNS = ["left", "center", "right", "justify"];
export const FONTS = ["serif"];
export const TEXT_SIZES = ["small", "large"];
const ALIGNED = /^::: ?(center|right|justify)[ \t]*\n([\s\S]*?)\n:::[ \t]*(?:\n+|$)/;

export const ALIGN_BLOCK: Rule = {
  markdownTokenizer: {
    name: "alignBlock",
    level: "block",
    start: (src: string) => {
      const m = /(\n)::: ?(center|right|justify)\b/.exec(src);
      return m ? m.index + m[1].length : -1;
    },
    tokenize(src: string, _tokens, lexer) {
      const m = ALIGNED.exec(src);
      return m
        ? { type: "alignBlock", raw: m[0], align: m[1], tokens: lexer.blockTokens(m[2]) }
        : undefined;
    },
  },
  parseMarkdown: (token, helpers) => {
    const content = helpers
      // inside a list its lines come as bare text
      .parseChildren(
        (token.tokens ?? []).map((t) => (t.type === "text" ? { ...t, type: "paragraph" } : t)),
      )
      .filter((n) => n.type === "paragraph" || n.type === "heading");
    return content.length ? { type: "alignBlock", attrs: { align: token.align }, content } : [];
  },
};

/** The span class of each mark; `markOfClass` reads it back. */
export const CLASS: Record<string, string> = {
  bold: "bold",
  italic: "italic",
  strike: "strike",
  highlight: "mark",
};
export const markOfClass = (name: string) =>
  Object.keys(CLASS).find((mark) => CLASS[mark] === name);

export const CARD_SPAN: Rule = {
  markdownTokenizer: {
    name: "cardSpan",
    level: "inline",
    start: (src: string) => src.indexOf("["),
    tokenize(src: string, _tokens, lexer) {
      const span = readSpan(src);
      return span
        ? {
            type: "cardSpan",
            raw: span.raw,
            classes: span.classes,
            tokens: lexer.inlineTokens(span.words),
          }
        : undefined;
    },
  },
  parseMarkdown: (token, helpers) => {
    const { classes } = token as { classes: string[] };
    const font = FONTS.find((f) => classes.includes(f)) ?? null;
    const size = TEXT_SIZES.find((s) => classes.includes(s)) ?? null;
    const marks = classes.map(markOfClass).filter((type): type is string => Boolean(type));
    const added: { type: string; attrs?: { font: string | null; size: string | null } }[] =
      marks.map((type) => ({ type }));
    if (font || size) added.push({ type: "cardSpan", attrs: { font, size } });
    return helpers
      .parseInline(token.tokens ?? [])
      .map((n) => (n.type === "text" ? { ...n, marks: [...(n.marks ?? []), ...added] } : n));
  },
};

export const INLINE_MATH: Rule = {
  markdownTokenizer: {
    name: "inlineMath",
    level: "inline",
    start: (src) => src.indexOf("$"),
    tokenize(src) {
      const m = INLINE.exec(src);
      return m ? { type: "inlineMath", raw: m[0], latex: m[1].trim() } : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: "inlineMath", attrs: { latex: token.latex } }),
};

const DISPLAY = /^\$\$((?:\\[\s\S]|[^\\$])+?)\$\$/;
export const BLOCK_MATH: Rule = {
  markdownTokenizer: {
    name: "blockMath",
    level: "block",
    start(src) {
      for (let i = 0; i < src.length; ) {
        if (src.startsWith("$$", i) && DISPLAY.test(src.slice(i))) return i;
        if (src[i] === "`") i = pastCode(src, i);
        else i += src[i] === "\\" ? 2 : 1;
      }
      return -1;
    },
    tokenize(src) {
      const m = DISPLAY.exec(src);
      return m ? { type: "blockMath", raw: m[0], latex: m[1].trim() } : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: "blockMath", attrs: { latex: token.latex } }),
};

const SIGN: Record<string, string> = { amp: "&", lt: "<", gt: ">" };
const decode = (text: string) => text.replace(/&(amp|lt|gt);/g, (_, name) => SIGN[name]);
/** A web address is plain words here: no link, and its stars and underscores are its own. */
const ADDRESS = /^(?:https?:\/\/|www\.)(?:\\[!-/:-@[-`{-~]|(?!==)[^\s<*\\`~[\]|$])+/i;
export const PLAIN_ADDRESS: Rule = {
  markdownTokenizer: {
    name: "plainAddress",
    level: "inline",
    start: (src) => src.search(/https?:\/\/|www\./i),
    tokenize(src) {
      const m = ADDRESS.exec(src);
      const text = m?.[0].replace(/\\([!-/:-@[-`{-~])/g, "$1");
      return m ? { type: "plainAddress", raw: m[0], text } : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: "text", text: decode(token.text ?? "") }),
};

export const TABLE: Rule = {
  parseMarkdown: (token, helpers) => {
    const row = (cells: MarkdownToken[], type: string) =>
      helpers.createNode(
        "tableRow",
        {},
        cells.map((c, i) => {
          const align = token.align?.[i] ?? null;
          const content = helpers.parseInline(c.tokens ?? []);
          return helpers.createNode(type, { align: align === "left" ? null : align }, [
            helpers.createNode("paragraph", undefined, content),
          ]);
        }),
      );
    return helpers.createNode("table", undefined, [
      row(token.header, "tableHeader"),
      ...token.rows.map((cells: MarkdownToken[]) => row(cells, "tableCell")),
    ]);
  },
};
