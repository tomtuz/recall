import styles from "./AccountPlace.module.css";

/** Keeps the account's place in a header until it is known who is here: as large as the avatar's
 *  button, and nothing to press. */
export default function AccountPlace() {
  return <span className={styles.place} data-account-place="" aria-hidden="true" />;
}
