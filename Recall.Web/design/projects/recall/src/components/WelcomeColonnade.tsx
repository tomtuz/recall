import styles from "./WelcomeColonnade.module.css";

/** The colonnade above a moonlit bay with the welcome and a card to try in front of it: words at
 *  the left, the card at the right, one above the other on a phone. */
export default function WelcomeColonnade({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.stage}>
      <div className={styles.painting} aria-hidden="true" />
      <div className={styles.front}>{children}</div>
    </div>
  );
}
