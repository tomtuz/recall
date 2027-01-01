// Lossless Markdown serializer for Recall's card schema. Uses standard Markdown marks where
// unambiguous and falls back to `[words]{.bold}` spans for edge cases (nested fences, brackets, etc.).

import { CLASS } from "./rules.ts";

type MdMark = { type: string; attrs?: { font?: string; size?: string } };
export type MdNode = {
  type?: string;
  text?: string;
  attrs?: { latex?: unknown; start?: number; language?: string; level?: number };
  marks?: MdMark[];
  content?: MdNode[];
};
type Sign = {
  text?: string;
  math?: string;
  line?: boolean;
  keys: string[];
  shown?: boolean;
};
type BlockWriter = (node: MdNode, parent?: MdNode, index?: number) => string;
type InlineWordsWriter = (nodes: MdNode[], parent?: MdNode) => string;
type BlockHandler = (
  node: MdNode,
  block: BlockWriter,
  parent?: MdNode,
  index?: number,
  words?: InlineWordsWriter,
) => string;

/** Marks in the order they nest, outermost first, with their signs. */
const SIGNS: Record<string, string> = { bold: "**", italic: "*", strike: "~~", highlight: "==" };
const LETTER = /[\p{L}\p{N}]/u;
const POINT = /[!-/:-@[-`{-~]/;
const INLINE = new Set(["text", "inlineMath", "hardBreak"]);
const isStar = (key: string) => key === "bold" || key === "italic";
const has = <T>(list: T[], key: T) => list.includes(key);
const NBSP = String.fromCharCode(160);

const keyOf = ({ type, attrs }: MdMark) =>
  type === "cardSpan" ? `.${[attrs?.font, attrs?.size].filter(Boolean).join(" .")}` : type;

/** A formula as it can be read back: no space at its ends, a `$` of its own escaped. */
const formula = (latex: unknown) =>
  String(latex ?? "")
    .trim()
    .replace(/\\[\s\S]|\$|\\$/g, (sign) => ({ $: "\\$", "\\": "" })[sign] ?? sign);

/** The words as single signs, each with its marks. Spaces at a line's ends go (four or more at
 *  its start are an indent and stay), and an empty line keeps a hard space. */
function signsOf(nodes: MdNode[], cell: boolean): Sign[] {
  const lines: Sign[][] = [[]];
  for (const node of nodes) {
    if (node.type === "hardBreak" && !cell) lines.push([]);
    else if (node.type === "inlineMath") {
      const latex = formula(node.attrs?.latex).replace(/\s*\n\s*/g, " ");
      if (!latex) continue;
      // `\|` cannot stand in a table cell; \Vert is the same sign
      const text = cell
        ? latex.replace(/\\\|(?=[A-Za-z])/g, "\\Vert ").replace(/\\\|/g, "\\Vert")
        : latex;
      lines.at(-1)?.push({ math: text, keys: [] });
    } else {
      const keys = (node.marks ?? []).map(keyOf).filter((key) => key !== ".");
      for (const sign of node.text ?? " ")
        lines.at(-1)?.push(sign === "\n" ? { text: " ", keys } : { text: sign, keys });
    }
  }
  if (cell)
    lines[0].forEach((sign, i, line) => {
      const slash = sign.text === "|" && line[i - 1]?.text === "\\" && has(sign.keys, "code");
      if (slash) sign.keys = sign.keys.filter((key) => key !== "code");
    });
  const space = (sign?: Sign) => sign?.text === " " || sign?.text === "\t";
  const out: Sign[] = [];
  lines.forEach((line, n) => {
    while (space(line.at(-1))) line.pop();
    let indent = 0;
    while (space(line[indent])) indent += 1;
    line.splice(0, indent);
    if (indent > 3 && !cell)
      line.unshift(...Array.from({ length: indent }, () => ({ text: NBSP, keys: [] })));
    if (!line.length && n && n < lines.length - 1) line.push({ text: NBSP, keys: [] });
    if (n) out.push({ line: true, keys: [] });
    out.push(...line);
  });
  while (out.at(-1)?.line) out.pop();
  while (out[0]?.line) out.shift();
  return out;
}

/** A space, a formula or a line break shows no mark of its own: it carries what both its
 *  neighbours carry, so a mark always begins and ends at a sign that shows it. */
function settle(signs: Sign[]): Sign[] {
  const sides = (from: number, step: number) => {
    const found: string[][] = [];
    let last: string[] = [];
    for (let i = from; i >= 0 && i < signs.length; i += step) {
      found[i] = last;
      if (signs[i].text?.trim()) last = signs[i].keys;
    }
    return found;
  };
  const left = sides(0, 1);
  const right = sides(signs.length - 1, -1);
  return signs.map((sign, i) => {
    if (sign.text?.trim()) return { ...sign, shown: true };
    const both = left[i].filter((key) => has(right[i], key));
    const own = sign.text ? both.filter((key) => has(sign.keys, key)) : both;
    return { ...sign, keys: sign.text ? own : own.filter((key) => key !== "code") };
  });
}

function codeText(text: string): string {
  const runs = (text.match(/`+/g) ?? []).map((run) => run.length);
  let size = 1;
  while (has(runs, size)) size += 1;
  const pad = /^`|`$/.test(text) || (/^ .* $/.test(text) && text.trim()) ? " " : "";
  return "`".repeat(size) + pad + text + pad + "`".repeat(size);
}

/** One line (or lines) of formatted words. `asWords` writes plain words as plain words; `cell`:
 *  for a table, where a line break and `\|` cannot stand. */
export function writeInline(
  nodes: MdNode[],
  asWords: (text: string) => string,
  cell = false,
): string {
  const signs = settle(signsOf(nodes, cell));
  // a < outside words and code with a ` or a \ before a point confuse the search for a
  // mark's end: no signs in such a text
  const code = (s?: Sign) => s && has(s.keys, "code");
  const odd = (s: Sign, i: number) =>
    s.text === "`" ||
    s.text === "<" ||
    (s.text === "\\" && !(code(signs[i + 1]) && /[^!-/:-@[-`{-~]/.test(signs[i + 1].text ?? "")));
  const risky = signs.some((s, i) => s.math?.includes("<") || (code(s) && odd(s, i)));
  const blank = (i: number) =>
    !signs[i] || signs[i].line || (signs[i].text && !signs[i].text.trim());

  function endOf(key: string, from: number, to: number) {
    let end = from;
    while (end < to && has(signs[end].keys, key)) end += 1;
    while (!signs[end - 1].shown) end -= 1;
    return end;
  }

  /** A mark may stand here with any sign inside it: a space, a formula or a plain point. */
  const open = (i: number, active: string[]) =>
    blank(i) ||
    signs[i].math != null ||
    (POINT.test(signs[i].text ?? "") && signs[i].keys.every((k) => has(active, k)));

  /** Whether Markdown is sure to read this mark's signs around [from, to). */
  function sure(key: string, from: number, to: number, together: string[], active: string[]) {
    if (key === "highlight") return true; // looked at once its words are written
    const sign = SIGNS[key]?.[0];
    if (!sign || risky) return false;
    const inside = signs.slice(from, to);
    if (inside.some((s) => s.math?.includes(sign) || (code(s) && s.text === sign))) return false;
    const known = (k: string) => has(active, k) || (has(together, k) && (k === key || isStar(k)));
    const clean = (s: Sign) => (s.text == null || LETTER.test(s.text)) && s.keys.every(known);
    const nested = isStar(key) && active.some(isStar); // a star inside a star must be plain to read
    if ((nested || !open(from - 1, active)) && !clean(signs[from])) return false;
    if ((nested || !open(to, active)) && !clean(signs[to - 1])) return false;
    const near = (s?: Sign) => s?.shown && s.keys.some((k) => isStar(k) && !has(active, k));
    const inner = (s: Sign) =>
      s.keys.some((k) => isStar(k) && !has(active, k) && !has(together, k));
    const between = isStar(key) && together.some((k) => !isStar(k)); // *~~a **b**~~*
    if (between && (inner(signs[from]) || inner(signs[to - 1]))) return false;
    return !isStar(key) || !(near(signs[from - 1]) || near(signs[to]));
  }

  function mark(from: number, to: number, keys: string[], active: string[]) {
    let text = has(keys, "code")
      ? codeText(
          signs
            .slice(from, to)
            .map((s) => s.text)
            .join(""),
        ) // prettier-ignore
      : render(from, to, [...active, ...keys]);
    let plain = Object.keys(SIGNS).filter(
      (key) =>
        has(keys, key) &&
        sure(key, from, to, keys, active) &&
        (key !== "highlight" || !text.includes("=")),
    );
    // one mark inside a span leaves the others beside its bracket: then all of them go in
    const loose = !open(from - 1, active) || !open(to, active);
    if (loose && keys.some((key) => SIGNS[key] && key !== "highlight" && !has(plain, key)))
      plain = plain.filter((key) => key === "highlight");
    const classes = [
      ...keys.filter((key) => key[0] === "."),
      ...Object.keys(CLASS)
        .filter((key) => has(keys, key) && !has(plain, key))
        .map((key) => `.${CLASS[key]}`),
    ];
    if (classes.length) text = `[${text}]{${classes.join(" ")}}`;
    return plain.reduceRight((words, key) => SIGNS[key] + words + SIGNS[key], text);
  }

  function render(from: number, to: number, active: string[]): string {
    let out = "";
    let i = from;
    while (i < to) {
      const sign = signs[i];
      const fresh = sign.shown ? sign.keys.filter((key) => !has(active, key)) : [];
      if (sign.line) {
        out += "\n";
        i += 1;
      } else if (sign.math != null) {
        const next = signs[i + 1];
        out += `$${sign.math}$${next && (next.math != null || /\d/.test(next.text ?? "")) ? " " : ""}`;
        i += 1;
      } else if (fresh.length) {
        const ends = fresh.map((key) => endOf(key, i, to));
        const end = Math.max(...ends);
        out += mark(
          i,
          end,
          fresh.filter((_, n) => ends[n] === end),
          active,
        ); // prettier-ignore
        i = end;
      } else {
        let words = "";
        const plain = (s: Sign) => s.text && !(s.shown && s.keys.some((key) => !has(active, key)));
        for (; i < to && plain(signs[i]); i += 1) words += signs[i].text;
        out += asWords(words);
      }
    }
    return out;
  }
  return render(0, signs.length, []);
}

const isList = (node?: MdNode) => node?.type === "bulletList" || node?.type === "orderedList";

/** Two lists of one kind in a row would be read as one, so every second one has the other sign. */
function secondInARow(node: MdNode, parent: MdNode, index: number) {
  let other = false;
  for (let i = index - 1; i >= 0; i -= 1) {
    const before = parent.content?.[i];
    if (!before) break;
    if (before.type === "paragraph" && !before.content?.length) continue;
    if (before.type !== node.type) break;
    other = !other;
  }
  return other;
}

function writeItem(item: MdNode, block: BlockWriter) {
  let out = "";
  let before: MdNode | null = null;
  (item.content ?? []).forEach((child, i) => {
    const text = block(child, item, i);
    if (!text) return;
    const rule = /^[\s|:-]+$/.test(text.split("\n")[0]); // "- |" under words would be a table
    const close =
      !rule && before?.type === "paragraph" && isList(child) && (child.attrs?.start ?? 1) === 1;
    out += (out ? (close ? "\n" : "\n\n") : "") + text;
    before = child;
  });
  return out;
}

function writeList(node: MdNode, block: BlockWriter, parent?: MdNode, index = 0) {
  const other = parent?.content ? secondInARow(node, parent, index) : false;
  let number = node.attrs?.start ?? 1;
  const items: string[] = [];
  for (const item of node.content ?? []) {
    const text = writeItem(item, block);
    if (!text) continue; // an item without words is not kept
    const sign =
      node.type === "orderedList" ? `${number++}${other ? ")" : "."} ` : other ? "* " : "- "; // prettier-ignore
    items.push(sign + text.replace(/\n(?=[^\n])/g, `\n${" ".repeat(sign.length)}`));
  }
  return items.join("\n");
}

/** How each block is written where TipTap's own way is not safe; the others write themselves. */
export const BLOCKS: Record<string, BlockHandler> = {
  // empty lines are room to write in the editor, not part of a card
  doc: (node, block) =>
    (node.content ?? [])
      .map((child, i) =>
        child.type === "paragraph" && !child.content ? "" : block(child, node, i),
      )
      .filter(Boolean)
      .join("\n\n"),
  blockMath(node) {
    const latex = formula(node.attrs?.latex);
    return latex && `$$\n${latex}\n$$`;
  },
  bulletList: writeList,
  orderedList: writeList,
  codeBlock(node) {
    const code = (node.content ?? []).map((n) => n.text).join("");
    const longest = Math.max(2, ...(code.match(/`+/g) ?? []).map((run) => run.length));
    const fence = "`".repeat(longest + 1);
    return `${fence}${node.attrs?.language || ""}\n${code}\n${fence}`;
  },
  heading(node, _block, _parent, _index, words) {
    // a heading is one line: a break in it begins a second heading
    const lines: MdNode[][] = [[]];
    for (const part of node.content ?? [])
      if (part.type === "hardBreak") lines.push([]);
      else lines.at(-1)?.push(part);
    return lines
      .map((line) => (line.length ? (words?.(line, node).trim() ?? "") : ""))
      .filter(Boolean)
      .map((line) => line.replace(/(^|\s)(#+)$/, "$1\\$2")) // else # at the end is lost
      .map((line) => `${"#".repeat(node.attrs?.level ?? 2)} ${line}`)
      .join("\n\n");
  },
  blockquote(node, block) {
    const parts = (node.content ?? []).map((child, i) => block(child, node, i)).filter(Boolean);
    if (!parts.length) return "";
    return parts
      .join("\n\n")
      .replace(/^(?=.)/gm, "> ")
      .replace(/^$/gm, ">");
  },
};

export const isInline = (nodes: MdNode[]) =>
  nodes.length > 0 && nodes.every((n) => INLINE.has(n.type ?? ""));
