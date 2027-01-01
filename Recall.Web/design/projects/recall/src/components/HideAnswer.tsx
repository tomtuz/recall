import styles from "./HideAnswer.module.css";
import { IconEye } from "./Icons.tsx";

/** Beside the word "Answer": hides the answer again, so the same card can be tried once more. It
 *  takes no room of its own. The keyboard goes on in the card, which starts from its top. */
export default function HideAnswer({ onHide }: { onHide?: () => void }) {
  if (!onHide) return null;
  return (
    <button
      type="button"
      className={styles.hide}
      aria-label="Hide the answer"
      title="Hide the answer (Space)"
      onClick={(event) => {
        const card = event.currentTarget.closest<HTMLElement>("section[tabindex]");
        onHide();
        card?.focus({ preventScroll: true });
        card?.scrollTo(0, 0);
      }}
    >
      <IconEye size={20} />
    </button>
  );
}
