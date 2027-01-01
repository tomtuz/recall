// Underlines the words the dictionaries do not know while a card is written. It only draws: the
// card's text, its history and what is saved never change.
import { type EditorState, Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import {
  isBroken,
  isOwn,
  isRight,
  learn,
  onSpellingChange,
  type SpellingChoice,
} from "./checker.ts";
import { wordsOf } from "./letters.ts";

export type SpellWord = { word: string; from: number; to: number };
export type SpellHit = SpellWord & { own: boolean };
export type SpellPluginOptions = { lang: SpellingChoice; misspelt: string };

const key = new PluginKey<DecorationSet>("spelling");
const PAUSE = 250; // ms after the last letter

/** Every word of the card worth checking: [{ word, from, to }]. Code and formulas are left out;
 *  a word half in bold is one word. */
function readWords(doc: EditorState["doc"]): SpellWord[] {
  const words: SpellWord[] = [];
  doc.descendants((block, pos) => {
    if (!block.isTextblock) return true;
    if (block.type.spec.code) return false;
    let line = "";
    block.forEach((node) => {
      const said = node.isText && !node.marks.some((mark) => mark.type.name === "code");
      line += said ? node.text : " ".repeat(node.nodeSize);
    });
    for (const { word, at, length } of wordsOf(line))
      words.push({ word, from: pos + 1 + at, to: pos + 1 + at + length });
    return false;
  });
  return words;
}

const marked = (state: EditorState) => key.getState(state)?.find() ?? [];
const same = (a: Decoration[], b: Decoration[]) =>
  a.length === b.length && a.every((d, i) => d.from === b[i].from && d.to === b[i].to);

/** The word at a place when there is something to do about it: { word, from, to, own }. */
export function wordAt(state: EditorState, lang: SpellingChoice, pos: number): SpellHit | null {
  const hit = readWords(state.doc).find((w) => w.from <= pos && pos <= w.to);
  if (!hit) return null;
  const own = isOwn(hit.word);
  return own || isRight(hit.word, lang) === false ? { ...hit, own } : null;
}

/** The wrong word just typed, else the next one after the caret, from the top again at the end. */
export function nextWrong(state: EditorState, lang: SpellingChoice): SpellWord | undefined {
  const all = readWords(state.doc).filter((w) => isRight(w.word, lang) === false);
  const { to } = state.selection;
  const seen = (w: SpellWord) => marked(state).some((d) => d.from === w.from);
  return all.find((w) => w.to === to && !seen(w)) ?? all.find((w) => w.from >= to) ?? all[0];
}

export function selectWord(view: EditorView, { from, to }: Pick<SpellWord, "from" | "to">) {
  const { state } = view;
  view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, from, to)).scrollIntoView());
}

/** Writes the word anew in the same look; one undo brings the old one back. */
export function replaceWord(
  view: EditorView,
  { from, to }: Pick<SpellWord, "from" | "to">,
  word: string,
) {
  const { tr, doc, schema } = view.state;
  const marks = doc.resolve(from).marksAcross(doc.resolve(to)) ?? [];
  tr.replaceWith(from, to, schema.text(word, marks));
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from + word.length)));
  view.focus();
}

/** `now()` gives what is in force: { lang: "both" | "en" | "lt" | "off", misspelt: a class }. */
export const spellPlugin = (now: () => SpellPluginOptions) =>
  new Plugin({
    key,
    state: {
      init: () => DecorationSet.empty,
      apply: (tr, set) => tr.getMeta(key) ?? (tr.docChanged ? set.map(tr.mapping, tr.doc) : set),
    },
    props: {
      decorations: (state) => key.getState(state),
    },
    view(view) {
      let timer: ReturnType<typeof setTimeout> | number = 0;
      let writing = false; // the word at the caret is still being typed: not wrong yet
      const later = (ms: number) => {
        clearTimeout(timer);
        timer = setTimeout(run, ms);
      };
      function run() {
        if (view.isDestroyed) return;
        if (view.composing) return later(PAUSE);
        const { state } = view;
        const { lang, misspelt } = now();
        const words = lang === "off" || isBroken() ? [] : readWords(state.doc);
        const unknown = words.filter((w) => isRight(w.word, lang) === undefined);
        if (unknown.length)
          learn(
            unknown.map((w) => w.word),
            lang,
          ).then(
            () => later(0),
            () => {},
          );
        const { empty, head } = state.selection;
        const wrong = words
          .filter((w) => isRight(w.word, lang) === false)
          .filter((w) => !(writing && empty && w.from <= head && head <= w.to))
          .map((w) => Decoration.inline(w.from, w.to, { class: misspelt, "data-misspelt": "" }));
        if (!same(marked(state), wrong))
          view.dispatch(state.tr.setMeta(key, DecorationSet.create(state.doc, wrong)));
      }
      const left = () => {
        writing = false;
        later(0);
      };
      const stop = onSpellingChange(() => later(0));
      view.dom.addEventListener("blur", left);
      later(0);
      return {
        update(_view, before) {
          if (before.doc !== view.state.doc) {
            writing = view.hasFocus();
            later(PAUSE);
          } else if (writing && !before.selection.eq(view.state.selection)) {
            left();
          }
        },
        destroy() {
          clearTimeout(timer);
          view.dom.removeEventListener("blur", left);
          stop();
        },
      };
    },
  });
