// The parts of a line that hold signs of their own: code, formulas and styled words. No imports,
// so list rows can read them without loading the editor.

export type SpanMatch = { raw: string; words: string; classes: string[] };

// $x$ is a formula only when the signs hug it and no digit follows (Pandoc's rule), so prices
// stay prices. A formula may hold an escaped \$.
export const INLINE =
  /^\$(?![\s$])((?:\\[\s\S]|[^$\\\n])*?[^\s\\$]|(?:\\[\s\S]|[^$\\\n])*?\\[^\s])\$(?![\d$])/;

/** Where the code that starts at `i` ends, or the next sign when it never closes. */
export function pastCode(src: string, i: number): number {
  const run = /^`+/.exec(src.slice(i))?.[0];
  if (!run) return i + 1;
  let at = i + run.length;
  for (;;) {
    at = src.indexOf(run, at);
    if (at < 0) return i + run.length;
    let end = at;
    while (src[end] === "`") end += 1;
    if (end - at === run.length) return end;
    at = end;
  }
}

const CLASSES = /^\]\{((?:\s*\.[a-z]+)+)\s*\}/;
/** `[words]{.serif .bold}`: its words may hold code, formulas, escaped signs, more spans. */
export function readSpan(src: string): SpanMatch | null {
  if (src[0] !== "[") return null;
  let depth = 0;
  for (let i = 0; i < src.length; ) {
    const sign = src[i];
    if (sign === "`") i = pastCode(src, i);
    else if (sign === "$") i += INLINE.exec(src.slice(i))?.[0].length ?? 1;
    else if (sign === "]" && depth === 1) {
      const m = CLASSES.exec(src.slice(i));
      if (!m || i < 2) return null;
      const classes = m[1].split(/\s*\./).filter(Boolean);
      return { raw: src.slice(0, i) + m[0], words: src.slice(1, i), classes };
    } else {
      if (sign === "[") depth += 1;
      else if (sign === "]") depth -= 1;
      if (!depth) return null;
      i += sign === "\\" ? 2 : 1;
    }
  }
  return null;
}

/** The text without its spans' brackets and classes; code and formulas stay as they are. */
export function spansOff(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; ) {
    const sign = text[i];
    const span = sign === "[" ? readSpan(text.slice(i)) : null;
    let end = i + (sign === "\\" ? 2 : 1);
    if (span) end = i + span.raw.length;
    else if (sign === "`") end = pastCode(text, i);
    out += span ? spansOff(span.words) : text.slice(i, end);
    i = end;
  }
  return out;
}
