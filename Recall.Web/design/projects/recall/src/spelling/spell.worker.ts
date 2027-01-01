// The spell checker's own thread: the dictionaries open and search here, so writing never waits.
// Asked { id, lang, words } it answers { id, right: [true, …] }; asked { id, langs, word }, the
// words that may have been meant.

import startEngine from "hunspell-wasm/wasm/hunspell.js";
import {
  type HunspellModule,
  openDictionary,
  type SpellDictionary,
  suggestFrom,
} from "./engine.ts";
import enFile from "./packed/en.bin?url";
import engineFile from "./packed/engine.bin?url";
import ltFile from "./packed/lt.bin?url";
import type { SpellLang } from "./studyWords.ts";
import { unpack, wordList } from "./unpack.ts";

type WorkerRequest = { id: number } & (
  | { lang: SpellLang; words: string[] }
  | { langs: SpellLang[]; word: string }
);

const createEngine = startEngine as (options?: {
  wasmBinary?: ArrayBuffer;
}) => Promise<HunspellModule>;

const FILES: Record<SpellLang, string> = { en: enFile, lt: ltFile };
const load = async (url: string) => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} did not load (${answer.status})`);
  return unpack(await answer.blob());
};

let engine: Promise<HunspellModule> | undefined;
const opened: Partial<Record<SpellLang, Promise<SpellDictionary>>> = {};
/** Each language opens once, when it is first needed. */
function dictionary(lang: SpellLang): Promise<SpellDictionary> {
  engine ??= load(engineFile).then((wasmBinary) => createEngine({ wasmBinary }));
  opened[lang] ??= Promise.all([engine, load(FILES[lang])]).then(([m, words]) =>
    openDictionary(m, lang, ...wordList(new TextDecoder().decode(words))),
  );
  return opened[lang];
}

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const { id } = data;
  try {
    if ("words" in data) {
      const { right } = await dictionary(data.lang);
      self.postMessage({ id, right: data.words.map(right) });
    } else {
      const all = await Promise.all(data.langs.map(dictionary));
      self.postMessage({ id, found: suggestFrom(all, data.word) });
    }
  } catch (error) {
    self.postMessage({ id, failed: error instanceof Error ? error.message : String(error) });
  }
};
