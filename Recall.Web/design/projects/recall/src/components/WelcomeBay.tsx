import styles from "./WelcomeBay.module.css";

/** The stone arch above a sunlit bay beside the welcome page; decoration only. */
export default function WelcomeBay() {
  return <div className={styles.bay} aria-hidden="true" />;
}
