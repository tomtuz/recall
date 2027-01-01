// Letters and words, without a dictionary: which words of a text are worth checking, how far two
// words are apart, and the other ways a word may be spelt.

const SIGNED: Record<string, string> = { a: "ą", c: "č", e: "ėę", i: "į", s: "š", u: "ųū", z: "ž" };
const PLAIN: Record<string, string> = Object.fromEntries(
  Object.entries(SIGNED).flatMap(([plain, all]) => [...all].map((sign) => [sign, plain])),
);
const plain = (letter: string) => PLAIN[letter] ?? letter;
const MOST_FORMS = 1500;

/** The word with every mix of Lithuanian signs its plain letters may stand for. */
export function plainLetters(word: string): string[] {
  let forms = [""];
  for (const letter of word) {
    const low = letter.toLowerCase();
    const more = [...(SIGNED[low] ?? "")].map((s) => (low === letter ? s : s.toUpperCase()));
    if (forms.length * (more.length + 1) > MOST_FORMS) return [];
    forms = [letter, ...more].flatMap((next) => forms.map((form) => form + next));
  }
  return forms.slice(1);
}

// what may follow the "our" of colour: anything else ("fourm", "courner") is a slip
const AFTER_OUR =
  "s|'s|ed|er|ers|ing|ings|ite|ites|itism|able|ably|al|ally|ation|ful|fully|less|some|hood|hoods|ly|liness|y|ies|ist|ists|ism|ize|ized|izes|izing";
const BRITISH: [RegExp, string][] = [
  [new RegExp(`our(${AFTER_OUR})?$`), "or$1"], // colour
  [/is(e[drs]?|ing|ations?)$/, "iz$1"], // organise
  [/ys(e[drs]?|ing)$/, "yz$1"], // analyse
  [/re(s?)$/, "er$1"], // centre
  [/ll(ed|ing|ers?)$/, "l$1"], // modelling
  [/ence(s?)$/, "ense$1"], // defence
];
/** The American forms of a word written the British way; the English dictionary is American. */
export const usSpelling = (word: string): string[] =>
  BRITISH.filter(([british]) => british.test(word)).map(([british, us]) =>
    word.replace(british, us),
  );

/** How many slips lead from one word to another; a missing Lithuanian sign is a small one. */
export function slips(a: string, b: string): number {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  const rows = [Array.from({ length: y.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= x.length; i += 1) {
    rows[i] = [i];
    for (let j = 1; j <= y.length; j += 1) {
      const swap = x[i - 1] === y[j - 1] ? 0 : plain(x[i - 1]) === plain(y[j - 1]) ? 0.2 : 1;
      const turned = i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1];
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + swap,
        turned ? rows[i - 2][j - 2] + 0.9 : Number.POSITIVE_INFINITY,
      );
    }
  }
  return rows[x.length][y.length];
}

/** Nearest first, each once, without the far ones; a word cut in two only when nothing whole is
 *  near ("ofcourse", not "lietu viskas"). */
export function closest(word: string, found: string[]): string[] {
  const all = [...new Set(found)]
    .filter((other) => !other.includes("-") || word.includes("-"))
    .map((other) => ({ other, far: slips(word, other), cut: other.includes(" ") }))
    .sort((a, b) => a.far - b.far);
  const whole = all.filter((x) => !x.cut);
  const near = whole.length > 0 && whole[0].far <= 1;
  // the dictionary's own first answer ("alot": "a lot") stands even so
  const cuts = all.filter((x) => x.cut && (!near || x.other === found[0])).slice(0, 1);
  return [...cuts, ...whole]
    .filter((x) => x.far <= Math.max(2, (whole[0]?.far ?? 1) + 1))
    .map((x) => x.other);
}

export type WordHit = { word: string; at: number; length: number };

const WORD = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;
// names, addresses, versions, commands and formula signs (xᵢ, Δx) are not words to correct
const NOT_WORDS = /[\d_@\\#$\p{Lm}\p{Script=Greek}]|:\/\/|\p{L}\.\p{L}|^\W?\//u;
const CODED = /\p{Lu}{2}|\p{Ll}\p{Lu}/u; // API, JavaScript
const LATIN = /^[\p{Script=Latin}\p{M}'’]+$/u;

/** The words of a line worth checking: [{ word, at, length }]. */
export function wordsOf(line: string): WordHit[] {
  const found: WordHit[] = [];
  for (const chunk of line.matchAll(/\S+/g)) {
    if (NOT_WORDS.test(chunk[0])) continue;
    for (const { 0: text, index } of chunk[0].matchAll(WORD))
      if (text.length > 2 && !CODED.test(text) && LATIN.test(text))
        found.push({
          word: text.normalize("NFC").replaceAll("’", "'"),
          at: chunk.index + index,
          length: text.length,
        });
  }
  return found;
}
