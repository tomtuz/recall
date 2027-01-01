// The languages a card's code may be in and what colours them: for reading and for writing.
import bash from "highlight.js/lib/languages/bash";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import php from "highlight.js/lib/languages/php";
import plaintext from "highlight.js/lib/languages/plaintext";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import { createLowlight } from "lowlight";

export const CODE_LANGUAGES = [
  ["", "Plain text"],
  ["javascript", "JavaScript"],
  ["typescript", "TypeScript"],
  ["python", "Python"],
  ["csharp", "C#"],
  ["java", "Java"],
  ["c", "C"],
  ["cpp", "C++"],
  ["sql", "SQL"],
  ["json", "JSON"],
  ["bash", "Shell"],
  ["xml", "HTML / XML"],
  ["css", "CSS"],
  ["go", "Go"],
  ["rust", "Rust"],
  ["php", "PHP"],
  ["yaml", "YAML"],
];
const ALIASES: Record<string, string> = {
  js: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
};
Object.assign(ALIASES, { py: "python", cs: "csharp", "c#": "csharp", "c++": "cpp", rs: "rust" });
Object.assign(ALIASES, { sh: "bash", shell: "bash", html: "xml", yml: "yaml", golang: "go" });
/** The list's own name for a language written short, as after ```js; others stay as written. */
export const languageOf = (name?: string | null): string =>
  ALIASES[name?.toLowerCase() ?? ""] ?? name ?? "";
const colours = createLowlight({
  plaintext,
  javascript,
  typescript,
  python,
  csharp,
  java,
  c,
  cpp,
  sql,
  json,
  bash,
  xml,
  css,
  go,
  rust,
  php,
  yaml,
});
const known = (language?: string | null) =>
  language && colours.registered(language) ? language : "plaintext";
/** Code without a language is plain: guessing one tried 16 grammars on every key. A pasted block
 *  gets its language once instead (guessLanguage). */
export const lowlight = {
  ...colours,
  highlight: (language: string | undefined, code: string) =>
    colours.highlight(known(language), code),
  highlightAuto: (code: string) => colours.highlight("plaintext", code),
};
/** The language a piece of code is most likely written in, or null when it is not clear. */
export function guessLanguage(code: string): string | null {
  const subset = CODE_LANGUAGES.map(([id]) => id).filter(Boolean);
  const { language, relevance = 0 } = colours.highlightAuto(code, { subset }).data ?? {};
  return relevance >= 5 ? (language ?? null) : null;
}
