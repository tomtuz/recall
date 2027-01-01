// Hunspell over its WebAssembly build: is a word right, and what may have been meant. Runs in
// the worker (spell.worker.ts) and in node tests; both give it the engine and the word lists.
import { closest, plainLetters, usSpelling } from "./letters.ts";
import { type SpellLang, STUDY_WORDS } from "./studyWords.ts";

export type HunspellModule = {
  HEAPU8: Uint8Array;
  HEAPU32: Uint32Array;
  FS: {
    writeFile(path: string, data: string): void;
    unlink(path: string): void;
  };
  _malloc(size: number): number;
  _free(ptr: number): void;
  _Hunspell_create(aff: number, dic: number): number;
  _Hunspell_add(handle: number, word: number): number;
  _Hunspell_add_with_affix(handle: number, word: number, example: number): number;
  _Hunspell_spell(handle: number, word: number): number;
  _Hunspell_suggest(handle: number, list: number, word: number): number;
  _Hunspell_free_list(handle: number, list: number, count: number): void;
};

export type SpellDictionary = {
  right(word: string): boolean;
  suggest(word: string): string[];
};

const encode = new TextEncoder();
const decode = new TextDecoder();
const SHOWN = 5;

/** `m` is the engine, `aff` and `dic` the texts of one language's dictionary. */
export function openDictionary(
  m: HunspellModule,
  lang: SpellLang,
  aff: string,
  dic: string,
): SpellDictionary {
  const withText = <T>(words: string[], use: (...ptrs: number[]) => T): T => {
    const at = words.map((word) => {
      const bytes = encode.encode(`${word}\0`);
      const p = m._malloc(bytes.length);
      m.HEAPU8.set(bytes, p);
      return p;
    });
    try {
      return use(...at);
    } finally {
      for (const p of at) m._free(p);
    }
  };
  const read = (p: number) => decode.decode(m.HEAPU8.slice(p, m.HEAPU8.indexOf(0, p)));

  m.FS.writeFile("words.aff", aff);
  m.FS.writeFile("words.dic", dic);
  const handle = withText(["words.aff", "words.dic"], (a, d) => m._Hunspell_create(a, d));
  m.FS.unlink("words.aff");
  m.FS.unlink("words.dic");
  if (!handle) throw new Error(`The ${lang} dictionary cannot be read`);
  for (const [like, words] of STUDY_WORDS[lang] ?? [])
    for (const word of words)
      if (like) withText([word, like], (w, l) => m._Hunspell_add_with_affix(handle, w, l));
      else withText([word], (w) => m._Hunspell_add(handle, w));

  const knows = (word: string) => withText([word], (w) => m._Hunspell_spell(handle, w)) !== 0;
  const right = (word: string) => knows(word) || (lang === "en" && usSpelling(word).some(knows));
  const guess = (word: string) =>
    withText([word], (w) => {
      const list = m._malloc(4);
      const n = m._Hunspell_suggest(handle, list, w);
      const at = m.HEAPU32[list >> 2] >> 2;
      const found = Array.from({ length: Math.max(0, n) }, (_, i) => read(m.HEAPU32[at + i]));
      if (n > 0) m._Hunspell_free_list(handle, list, n);
      m._free(list);
      return found;
    });
  // a word typed without its Lithuanian signs ("aciu") is looked for with them first
  const signed = (word: string) => (lang === "lt" ? plainLetters(word).filter(knows) : []);
  return { right, suggest: (word) => [...signed(word), ...guess(word)] };
}

/** The nearest words of all these dictionaries, best first. */
export const suggestFrom = (dictionaries: SpellDictionary[], word: string): string[] =>
  closest(
    word,
    dictionaries.flatMap((d) => d.suggest(word)),
  ).slice(0, SHOWN);
