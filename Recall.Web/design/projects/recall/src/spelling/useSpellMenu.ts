// The corrections of one underlined word: opened by a right click, a tap, or the shortcut that
// goes from one to the next. RichField draws the menu and hands it the keys.
import type { Editor } from "@tiptap/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { type SpellingChoice, suggest } from "./checker.ts";
import { nextWrong, replaceWord, type SpellWord, selectWord, wordAt } from "./plugin.ts";

export type SpellMenuState = SpellWord & { own?: boolean; found: string[]; first: boolean };
type OpenHit = SpellWord & { own?: boolean };
type OpenOptions = { first?: boolean; touch?: boolean };

export default function useSpellMenu(editor: Editor | null, lang: SpellingChoice) {
  const [menu, setMenu] = useState<SpellMenuState | null>(null); // { word, from, to, own, found, first }
  const turn = useRef(0);

  const close = useCallback(() => {
    turn.current += 1;
    setMenu(null);
  }, []);

  /** `first` marks the best word at once (keyboard); a pointer marks what it points at. */
  const open = useCallback(
    async (hit: OpenHit, { first = false, touch = false }: OpenOptions = {}) => {
      if (!editor || (touch && hit.own)) return; // a tap on a good word only moves the caret
      if (!touch) selectWord(editor.view, hit);
      const { doc } = editor.state;
      turn.current += 1;
      const now = turn.current;
      const found = hit.own ? [] : await suggest(hit.word, lang).catch(() => []);
      if (now !== turn.current || editor.isDestroyed || editor.state.doc !== doc) return;
      setMenu({ ...hit, found, first: first && found.length > 0 });
    },
    [editor, lang],
  );
  const openAt = useCallback(
    (pos: number, how?: OpenOptions) => {
      const hit = editor && wordAt(editor.state, lang, pos);
      if (hit) void open(hit, how);
      return Boolean(hit);
    },
    [editor, lang, open],
  );
  const openNext = useCallback(() => {
    const hit = editor && nextWrong(editor.state, lang);
    if (hit) void open(hit, { first: true });
    return Boolean(hit);
  }, [editor, lang, open]);

  // writing, moving the caret, pressing elsewhere or scrolling the page puts the menu away
  useEffect(() => {
    if (!menu || !editor) return undefined;
    const moved = ({
      transaction: t,
    }: {
      transaction: { docChanged: boolean; selectionSet: boolean };
    }) => (t.docChanged || t.selectionSet) && close();
    const outside = (event: Event) =>
      !(event.target as Element | null)?.closest?.("[data-spell-menu]") && close();
    editor.on("transaction", moved);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("scroll", outside, true);
    return () => {
      editor.off("transaction", moved);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("scroll", outside, true);
    };
  }, [menu, editor, close]);

  const correct = useCallback(
    (word: string) => {
      close();
      if (editor && menu) replaceWord(editor.view, menu, word);
    },
    [editor, menu, close],
  );
  const dismiss = useCallback(() => {
    close();
    if (menu) editor?.commands.setTextSelection(menu.to);
  }, [editor, menu, close]);
  return { menu, openAt, openNext, correct, dismiss };
}
