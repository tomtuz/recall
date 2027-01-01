import { useState } from "react";
import PaperCard from "./PaperCard.tsx";
import styles from "./SampleCard.module.css";

const COURSE = { id: "sample", cover: "observatory" };
const CARD = {
  id: "sample-stars",
  question: "Why do stars twinkle, but planets do not?",
  // short: it has to fit a card this low, on a phone too
  answer: "A star is a tiny point of light, so moving air shakes it. A planet is a wider disc.",
};

/** One real card to try before signing up, in the shape of a bank card: a click on the covered
 *  answer shows it.
 *  look: cloth (lying on linen) · bare (in front of a painting, a cloth-backed card under it) ·
 *  index (a low, wide index card on a band of cloth, only the question on it). */
export default function SampleCard({ look = "cloth" }: { look?: "cloth" | "bare" | "index" }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <section className={styles[look]} aria-label="Try a card">
      <PaperCard
        card={CARD}
        course={COURSE}
        frame="engraved"
        body={look === "bare" ? "cloth" : "stack"}
        invite
        revealed={revealed}
        onReveal={() => setRevealed(true)}
      />
    </section>
  );
}
