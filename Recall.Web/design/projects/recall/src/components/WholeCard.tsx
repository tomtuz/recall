import { aboveTools } from "./CardCorner.tsx";
import styles from "./PaperCard.module.css";
import RichText from "./RichText.tsx";

type WholeCardProps = { card: { question: string; answer: string }; tools?: boolean };

/** A card's question and answer under each other, unseen: it says how high the card has to be.
 *  tools: room is kept for the tools in its corner. */
export default function WholeCard({ card, tools = false }: WholeCardProps) {
  return (
    <div
      className={`${styles.whole} ${tools ? aboveTools : ""}`}
      data-whole=""
      aria-hidden="true"
      inert
    >
      <div className={styles.text}>
        <div className={styles.part} data-measure-prompt="">
          <h2 className={styles.label}>Question</h2>
          <RichText value={card.question} className={styles.question} />
        </div>
        <hr className={styles.rule} />
        <div className={styles.part} data-answer="">
          <h2 className={styles.label}>Answer</h2>
          <RichText value={card.answer} className={styles.answer} />
        </div>
      </div>
    </div>
  );
}
