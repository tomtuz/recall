import { cardStyle } from "../readyCards.ts";
import styles from "./ReadyCard.module.css";

/** A paper card with what is ready on it. The card is one picture, made for the phone and for the PC;
 *  the words and the button are real, so the number can change and be read aloud. */
export default function ReadyCard({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.card} style={cardStyle}>
      {children}
    </div>
  );
}
