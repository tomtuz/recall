import { CARD_COMMANDS, COMMANDS } from "../editor/commands.ts";
import { keysOf } from "../editor/keys.ts";
import Dialog from "./Dialog.tsx";
import Kbd from "./Kbd.tsx";
import styles from "./ShortcutsDialog.module.css";

const TABLE = {
  group: "In a table",
  items: [
    { id: "cell", label: "Next cell; after the last, a new row", keys: "Tab" },
    { id: "back", label: "Cell before", keys: "Shift+Tab" },
    { id: "row", label: "Row below; on an empty last row, out", keys: "Enter" },
    { id: "column", label: "Move column", keys: "Alt+Right" },
  ],
};
const GROUPS = [...COMMANDS, CARD_COMMANDS, TABLE];

/** Every shortcut of the card editor, read from the same list the tools use. */
export default function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      title="Shortcuts"
      description="Type / on an empty line to insert anything."
      size="lg"
      onRequestClose={onClose}
    >
      <div className={styles.groups}>
        {GROUPS.map(({ group, items }) => (
          <section key={group} className={styles.group} aria-label={group}>
            <h3 className={styles.name}>{group}</h3>
            <dl className={styles.list}>
              {items.map((item) => (
                <div key={item.id} className={styles.row}>
                  <dt>{item.label}</dt>
                  <dd className={styles.keys}>
                    {keysOf(item.keys).map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
