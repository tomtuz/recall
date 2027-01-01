import { devicesWords } from "../devicesWords.ts";
import { type TodayFacts, useFact } from "../liveFacts.ts";
import styles from "./DevicesLine.module.css";

type DevicesLineProps = {
  /** what this device counts */
  here: TodayFacts;
  onAsk: () => Promise<TodayFacts>;
};

/** Under today's cards: what the learner did meanwhile on another device. One line, there before
 *  the answer is. The numbers above stay: they count the cards listed below them. */
export default function DevicesLine({ here, onAsk }: DevicesLineProps) {
  const { state, value } = useFact(onAsk, `${here.review}:${here.fresh}`);
  return (
    <p className={styles.line} role="status">
      {state === "loading" && "Checking your other devices…"}
      {state === "offline" && "You are offline: only this device is counted."}
      {state === "failed" && "Your other devices could not be checked."}
      {value && devicesWords(here, value)}
    </p>
  );
}
