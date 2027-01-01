import { forwardRef } from "react";
import { keepWord } from "../spelling/checker.ts";
import { IconPlus, IconTrash } from "./Icons.tsx";
import SlashMenu, { type SlashMenuHandle } from "./SlashMenu.tsx";

type SpellMenuProps = {
  id?: string;
  word: string;
  own?: boolean;
  found?: string[];
  first?: boolean;
  at?: { left: number; top: number; bottom: number };
  field?: HTMLElement | null;
  onCorrect: (word: string) => void;
  onClose: () => void;
  preview?: boolean;
};

/** What may have been meant by an underlined word, best first, and keeping the word as the
 *  user's own (or taking it out again). `first` marks the best one for Enter; the pointer marks
 *  its own. */
const SpellMenu = forwardRef<SlashMenuHandle, SpellMenuProps>(function SpellMenu(
  {
    id,
    word,
    own = false,
    found = [],
    first = false,
    at,
    field,
    onCorrect,
    onClose,
    preview = false,
  },
  ref,
) {
  const items = [
    ...found.map((other, i) => ({ id: `word-${i}`, label: other, run: () => onCorrect(other) })),
    {
      id: "own",
      label: own ? "Remove from my words" : "Add to my words",
      icon: own ? IconTrash : IconPlus,
      apart: found.length > 0,
      run: () => {
        keepWord(word, !own);
        onClose();
      },
    },
  ];
  return (
    <SlashMenu
      ref={ref}
      id={id}
      label={own ? word : `Corrections for ${word}`}
      items={items}
      start={first ? 0 : -1}
      at={at}
      field={field}
      onPick={({ id: picked }) => items.find((item) => item.id === picked)?.run()}
      onClose={onClose}
      spelling
      preview={preview}
    />
  );
});

export default SpellMenu;
