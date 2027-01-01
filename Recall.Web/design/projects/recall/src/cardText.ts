// Card Markdown read as plain words, without the editor: list rows, search, accessible names
// and media bookkeeping load this alone, so a screen that never shows rich text never loads
// TipTap, KaTeX or highlight.js. The format itself is richSchema.js.

import { spansOff } from "./editor/span.ts";

type Markdown = string | null | undefined;

/** One part of a list row. `start`: where it begins in the text, which makes a steady key. */
interface RowPart {
  kind: "text" | "code" | "media" | "math";
  text: string;
  space: boolean;
  start: number;
}

export const IMAGE = /!\[([^\]\n]*)\]\(([^)\s]+)\)/g;
export const imagesIn = (text: string) =>
  [...text.matchAll(IMAGE)].map(([, alt, src]) => ({ src, alt: alt.trim() }));

// A sign written as itself (`\$5`, `2 \* 3`) waits as a private character while the marks go.
const HELD = 0xe000;
const hold = (text: string) =>
  text.replace(/\\([!-/:-@[-`{-~])/g, (_, c) => String.fromCharCode(HELD + c.charCodeAt(0)));
const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", nbsp: " " };
const release = (text: string) =>
  text
    .replace(/[\ue021-\ue07e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - HELD))
    .replace(/&(lt|gt|amp|nbsp);/g, (_, name) => ENTITIES[name]);
const BLOCK_MARKS = /^::: ?(?:images|center|right|justify)[^\n]*\n|^:::[ \t]*$/gm;
const VIDEO = /^::: ?video([^\n]*)\n[^\n]*\n:::[ \t]*$/gm;
const videoName = (title: string) => (title.trim() ? `[video: ${title.trim()}]` : "[video]");
/** A table (a line of cells above its rule) as words: a dot between the cells. */
const TABLE = /^\|.*\|[ \t]*\n\|(?: ?:?-+:? ?\|)+[ \t]*(?:\n\|.*\|[ \t]*)*$/gm;
const rowWords = (line: string) =>
  line
    .split("|")
    .map((c) => c.trim())
    .filter(Boolean)
    .join(" · ");
const tableWords = (text: string) =>
  text.replace(TABLE, (all) =>
    all
      .split("\n")
      .filter((_, i) => i !== 1)
      .map(rowWords)
      .join("\n"),
  );

/** Card text as plain words: for list rows, accessible names, search and counts. */
export function plainText(markdown: Markdown) {
  return release(marksOff(tableWords(hold(spansOff(String(markdown ?? ""))))));
}

/** A question's own words for a list: its picture is named only where there are no words. */
export const shortText = (markdown: Markdown) =>
  plainText(String(markdown ?? "").replace(IMAGE, "")) || plainText(markdown);

const marksOff = (text: string) =>
  text
    .replace(VIDEO, (_, title) => videoName(title))
    .replace(BLOCK_MARKS, "")
    .replace(IMAGE, (_, alt) => (alt.trim() ? `[image: ${alt.trim()}]` : "[image]"))
    .replace(/^(?:#{1,3}\s+|-{3,}\s*$)/gm, "")
    .replace(/```[^\n]*\n?/g, "")
    .replace(/\$\$([\s\S]+?)\$\$/g, "$1")
    .replace(/\$(?!\s)([^$\n]*[^$\s])\$(?!\d)/g, "$1")
    .replace(/(\*\*|__|==|~~)(.+?)\1/g, "$2")
    .replace(/(^|[^*\w])[*_]([^*_\n]+)[*_](?=[^*\w]|$)/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*(?:[-*+]|\d+\.|>)\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();

const table = (from: string, to: string): Record<string, string> =>
  Object.fromEntries([...from].map((c, i) => [c, [...to][i]]));
const SUB = table("0123456789+-=()aehijklmnoprstuvx", "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ");
const SUP = table("0123456789+-=()ni", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ");
const SYMBOL: Record<string, string> = {
  cdot: "·",
  times: "×",
  div: "÷",
  pm: "±",
  ge: "≥",
  geq: "≥",
  le: "≤",
  leq: "≤",
  ne: "≠",
  neq: "≠",
  approx: "≈",
  equiv: "≡",
  sim: "∼",
  propto: "∝",
  to: "→",
  rightarrow: "→",
  leftarrow: "←",
  Rightarrow: "⇒",
  infty: "∞",
  sum: "Σ",
  prod: "Π",
  int: "∫",
  partial: "∂",
  nabla: "∇",
  in: "∈",
  notin: "∉",
  subset: "⊂",
  cup: "∪",
  cap: "∩",
  emptyset: "∅",
  forall: "∀",
  exists: "∃",
  neg: "¬",
  land: "∧",
  lor: "∨",
  ldots: "…",
  dots: "…",
  cdots: "⋯",
  circ: "∘",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  theta: "θ",
  lambda: "λ",
  mu: "μ",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  tau: "τ",
  phi: "φ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Pi: "Π",
  Sigma: "Σ",
  Phi: "Φ",
  Omega: "Ω",
  quad: " ",
  qquad: " ",
};
const script = (text: string, map: Record<string, string>, mark: string) =>
  [...text].every((c) => map[c])
    ? [...text].map((c) => map[c]).join("")
    : text.length === 1
      ? mark + text
      : `${mark}(${text})`;
const group = (text: string) => (text.length > 1 && /[\s+\-−·×/]/.test(text) ? `(${text})` : text);

/** A formula as readable text for a list row (I_{n-1} \cdot EF → Iₙ₋₁ · EF); studied cards
 *  render the real formula. Innermost braces resolve first, so nesting works. */
export function texText(tex: string) {
  let s = String(tex)
    .replace(/\\(?:left|right|[bB]igg?[lr]?)\b/g, "")
    .replace(/\\[,;:! ]|\\\\|&/g, " ");
  for (let before = ""; before !== s; ) {
    before = s;
    s = s
      .replace(/([_^])\{([^{}]*)\}/g, (_, mark, inner) =>
        script(inner, mark === "_" ? SUB : SUP, mark),
      )
      .replace(/\\(?:text|math[a-z]+|operatorname|textbf|textit)\{([^{}]*)\}/g, "$1")
      .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, (_, a, b) => `${group(a)}/${group(b)}`)
      .replace(/\\sqrt\{([^{}]*)\}/g, (_, a) => `√${group(a)}`);
  }
  return s
    .replace(/\\([A-Za-z]+)/g, (_, name) => (Object.hasOwn(SYMBOL, name) ? SYMBOL[name] : name))
    .replace(/([_^])([A-Za-z0-9+\-=])/g, (_, mark, c) => script(c, mark === "_" ? SUB : SUP, mark))
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const PARTS =
  /```[^\n]*\n?([\s\S]*?)(?:\n?```|$)|(?:!\[[^\]\n]*\]\([^)\s]+\)\s*)+|\$\$([\s\S]+?)\$\$|(?<!\\)\$(?!\s)([^$\n]*[^$\s\\])\$(?!\d)|(?<!\\)`([^`\n]+)`/g;

/** Card text for a list row, in parts: words, code (shown in mono), formulas as text and each
 *  run of pictures as one marker. `space` says whether a space comes before the part. */
export function rowParts(markdown: Markdown) {
  const text = spansOff(String(markdown ?? ""))
    .replace(VIDEO, (_, title) => videoName(title))
    .replace(BLOCK_MARKS, "");
  const parts: RowPart[] = [];
  const push = (kind: RowPart["kind"], value: string, space: boolean, start: number) =>
    value && parts.push({ kind, text: value, space: parts.length > 0 && space, start });
  // a mark that spans a code or formula part leaves half of its pair in each slice
  const words = (raw: string, after: boolean, start: number) =>
    push(
      "text",
      plainText(raw)
        .replace(/\*\*|~~/g, "")
        .trim(),
      after || /^\s/.test(raw),
      start,
    );
  let at = 0;
  let block = false;
  for (const m of text.matchAll(PARTS)) {
    const raw = text.slice(at, m.index);
    words(raw, block, at);
    const space = block || /\s$/.test(raw);
    block = m[0].startsWith("```") || m[0].startsWith("!") || m[2] != null;
    if (m[0].startsWith("```")) push("code", m[1].replace(/\s+/g, " ").trim(), true, m.index);
    else if (m[0].startsWith("!")) {
      const n = [...m[0].matchAll(IMAGE)].length;
      push("media", n === 1 ? "picture" : `${n} pictures`, true, m.index);
    } else if (m[4] == null) push("math", texText(m[2] ?? m[3]), space || block, m.index);
    else push("code", m[4], space, m.index);
    at = m.index + m[0].length;
  }
  words(text.slice(at), block, at);
  return parts;
}

/** Every media reference a card's text holds, so storage can keep or clean up files. */
export const mediaRefs = (markdown: Markdown) => imagesIn(String(markdown ?? "")).map((i) => i.src);
