import { memo } from "react";
import { command } from "../editor/commands.ts";
import { keyText } from "../editor/keys.ts";
import { SPELLING, type SpellingChoice } from "../spelling/checker.ts";
import useMedia from "../useMedia.ts";
import CardPreviewDialog from "./CardPreviewDialog.tsx";
import styles from "./CardTools.module.css";
import CopyButton from "./CopyButton.tsx";
import { IconEye, IconKeyboard, IconSpelling } from "./Icons.tsx";
import ShortcutsDialog from "./ShortcutsDialog.tsx";
import ToolMenu from "./ToolMenu.tsx";

type CardToolsProps = {
  draft: { question?: string; answer?: string } | null;
  spelling: SpellingChoice;
  onSpelling: (choice: SpellingChoice) => void;
  onCopy: () => Promise<boolean> | boolean;
  copied?: number;
  open?: string | null;
  onOpen: (panel: string) => void;
  onClose: () => void;
  className?: string;
};

const CODES: Record<SpellingChoice, string> = { both: "EN LT", en: "EN", lt: "LT", off: "Off" };
const named = (id: string, label: string) => `${label} (${keyText(command[id].keys)})`;

/** The tools of the card as a whole, the same small row in every theme: preview, copy, spelling
 *  language, shortcuts; and the two windows they open. Everything comes from useCardWriting. */
const CardTools = memo(function CardTools({
  draft,
  spelling,
  onSpelling,
  onCopy,
  copied = 0,
  open = null,
  onOpen,
  onClose,
  className = "",
}: CardToolsProps) {
  const touch = useMedia("(pointer: coarse)");
  const language = SPELLING.find(([id]) => id === spelling) ?? SPELLING[0];
  return (
    <div className={`${styles.tools} ${className}`.trim()}>
      <button
        type="button"
        className={styles.tool}
        aria-label="Preview card"
        aria-haspopup="dialog"
        title={named("preview", "Preview")}
        onClick={() => onOpen("preview")}
      >
        <IconEye size={18} />
      </button>
      <CopyButton
        label={named("copy", "Copy card")}
        copy={onCopy}
        done={copied}
        size={18}
        className={styles.tool}
      />
      <ToolMenu
        label={`Spelling: ${language[1]} (${keyText(command.spelling.keys)})`}
        className={styles.spelling}
        end
        note={`${touch ? "Tap" : "Right-click"} an underlined word to correct it.`}
        icon={
          <>
            <IconSpelling size={18} />
            <span className={styles.code}>{CODES[spelling]}</span>
          </>
        }
        groups={[
          {
            label: "Check spelling",
            items: SPELLING.map(([id, label]) => ({
              id,
              label,
              checked: id === spelling,
              run: () => onSpelling(id),
            })),
          },
        ]}
      />
      <button
        type="button"
        className={`${styles.tool} ${styles.keyboard}`}
        aria-label="Shortcuts"
        aria-haspopup="dialog"
        title={named("help", "Shortcuts")}
        onClick={() => onOpen("help")}
      >
        <IconKeyboard size={18} />
      </button>
      {open === "preview" && draft && <CardPreviewDialog card={draft} onClose={onClose} />}
      {open === "help" && <ShortcutsDialog onClose={onClose} />}
    </div>
  );
});

export default CardTools;
