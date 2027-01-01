// What a card's question and answer may contain, shared by the editor, the renderer and the
// round-trip tests. Storage stays a Markdown string (the API field is plain text): CommonMark
// with single-newline breaks, **bold**, *italic*, ==highlight==, `code`, ``` fences, $…$ and
// $$…$$ math, lists, quotes, ## headings, --- dividers, `::: images` rows, `::: center` text
// `[words]{.serif .large}` styles, GitHub tables and `::: video` links. No raw HTML, no links.
import { type Extensions, Mark, Node } from "@tiptap/core";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import HardBreak from "@tiptap/extension-hard-break";
import Highlight from "@tiptap/extension-highlight";
import StarterKit from "@tiptap/starter-kit";
import { lowlight } from "./codeColours.ts";
import {
  CardBlockMath,
  CardInlineMath,
  CardMarkdown,
  CardParagraph,
  createMarkdown,
  PlainAddress,
} from "./editor/markdown.ts";
import {
  ALIGN_BLOCK,
  ALIGNS,
  CARD_SPAN,
  FONTS,
  IMAGE_ROW,
  KATEX,
  SIZES,
  TEXT_ALIGNS,
  TEXT_SIZES,
} from "./editor/rules.ts";
import { Table, TableCell, TableHeader, TableRow } from "./editor/table.ts";
import { VideoEmbed } from "./editor/video.ts";

export { mediaRefs, plainText } from "./cardText.ts";
export { languageOf } from "./codeColours.ts";

const cleanAlt = (alt: unknown) =>
  String(alt ?? "")
    .replace(/[[\]\n]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

type ImageItem = { src: string; alt: string };

/** One row of images: alone, or side by side, placed left/centre/right at size s/m/l.
 *  Markdown: bare `![alt](src)` lines (centre, medium) or a `::: images left s` block. */
export const ImageRow = Node.create({
  name: "imageRow",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return { align: { default: "center" }, size: { default: "m" }, images: { default: [] } };
  },
  parseHTML() {
    return [
      {
        tag: 'figure[data-type="image-row"]',
        getAttrs: (el) => {
          const element = el as HTMLElement;
          return {
            align: ALIGNS.includes(element.dataset.align ?? "") ? element.dataset.align : "center",
            size: SIZES.includes(element.dataset.size ?? "") ? element.dataset.size : "m",
            images: [...element.querySelectorAll("img")].map((img) => ({
              src: img.getAttribute("data-src") ?? "",
              alt: img.getAttribute("alt") ?? "",
            })),
          };
        },
      },
    ];
  },
  renderHTML({ node }) {
    // data-src, not src: copying a row to the clipboard must not make the page fetch anything.
    return [
      "figure",
      { "data-type": "image-row", "data-align": node.attrs.align, "data-size": node.attrs.size },
      ...(node.attrs.images as ImageItem[]).map((i) => ["img", { "data-src": i.src, alt: i.alt }]),
    ];
  },
  ...IMAGE_ROW,
  renderMarkdown: (node) => {
    const { align = "center", size = "m", images = [] } = node.attrs ?? {};
    const lines = (images as ImageItem[]).map((i) => `![${cleanAlt(i.alt)}](${i.src})`).join("\n");
    return align === "center" && size === "m"
      ? lines
      : `::: images ${align} ${size}\n${lines}\n:::`;
  },
});

/** Paragraphs and headings set centre, right or justified (left is the default and needs
 *  no block). Markdown: `::: center` … `:::`, the same fence as image rows. */
export const AlignBlock = Node.create({
  name: "alignBlock",
  group: "block",
  content: "(paragraph | heading)+",
  defining: true,
  addAttributes() {
    return { align: { default: "center" } };
  },
  parseHTML() {
    return [
      {
        tag: "div[data-align-block]",
        getAttrs: (el) => {
          const element = el as HTMLElement;
          return {
            align: TEXT_ALIGNS.includes(element.dataset.alignBlock ?? "")
              ? element.dataset.alignBlock
              : "center",
          };
        },
      },
    ];
  },
  renderHTML({ node }) {
    return [
      "div",
      { "data-align-block": node.attrs.align, style: `text-align: ${node.attrs.align}` },
      0,
    ];
  },
  ...ALIGN_BLOCK,
  renderMarkdown: (node, helpers) => {
    const words = helpers.renderChildren(node.content ?? [], "\n\n").trim();
    return words && `::: ${node.attrs?.align ?? "center"}\n${words}\n:::`;
  },
});

/** Text style on a run of words: serif font, small or large size, or both.
 *  Markdown: Pandoc's bracketed span, `[words]{.serif .large}`. The same span holds bold and
 *  the other marks (`.bold .italic .strike .mark`) where their signs would not be read. */
export const TextStyle = Mark.create({
  name: "cardSpan",
  addAttributes() {
    return { font: { default: null }, size: { default: null } };
  },
  parseHTML() {
    return [
      {
        tag: "span[data-font], span[data-size]",
        getAttrs: (el) => {
          const element = el as HTMLElement;
          return {
            font: FONTS.includes(element.dataset.font ?? "") ? element.dataset.font : null,
            size: TEXT_SIZES.includes(element.dataset.size ?? "") ? element.dataset.size : null,
          };
        },
      },
    ];
  },
  renderHTML({ mark }) {
    return [
      "span",
      { "data-font": mark.attrs.font ?? undefined, "data-size": mark.attrs.size ?? undefined },
      0,
    ];
  },
  ...CARD_SPAN,
});

// Single newlines are breaks (marked `breaks`), so a break is written back as a plain newline;
// plain-text cards written before formatting existed keep their line breaks.
const LineBreak = HardBreak.extend({ renderMarkdown: () => "\n" });

/** `base` with a field's own ways. The library notes the latest such copy on `base`, which lives as long as
 *  the app: that kept the last closed editor, with its whole window, in memory. */
function own(base: Node, ways: Record<string, unknown>) {
  const copy = base.extend(ways);
  base.child = null;
  return copy;
}

/** The extensions that define card content. Editor-only behaviour (node views, file drops,
 *  key bindings) is added on top in RichField; the renderer uses these as they are. */
export function cardExtensions({
  math = {},
  code = {},
  image = {},
  video = {},
}: {
  math?: Record<string, unknown>;
  code?: Record<string, unknown>;
  image?: Record<string, unknown>;
  video?: Record<string, unknown>;
} = {}): Extensions {
  return [
    StarterKit.configure({
      paragraph: false,
      codeBlock: false,
      hardBreak: false,
      heading: { levels: [2, 3] },
      link: false,
      underline: false,
    }),
    CardParagraph,
    LineBreak,
    Highlight,
    PlainAddress,
    CardInlineMath.configure({ katexOptions: KATEX, ...math }),
    CardBlockMath.configure({ katexOptions: KATEX, ...math }),
    own(CodeBlockLowlight, code).configure({
      lowlight,
      defaultLanguage: null,
      enableTabIndentation: true,
      tabSize: 2,
      HTMLAttributes: { spellcheck: "false" },
    }),
    own(ImageRow, image),
    own(VideoEmbed, video),
    Table,
    TableRow,
    TableHeader,
    TableCell,
    AlignBlock,
    TextStyle,
    CardMarkdown,
  ];
}

/** Reads and writes card Markdown without an editor. */
export const cardMarkdown = () => createMarkdown(cardExtensions());
