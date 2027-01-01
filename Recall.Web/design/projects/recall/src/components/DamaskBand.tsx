import type { ReactNode } from "react";
import styles from "./DamaskBand.module.css";

/** A band of wine-red damask across the whole page, as tall as what lies in its middle. */
export default function DamaskBand({ children }: { children: ReactNode }) {
  return <div className={styles.band}>{children}</div>;
}
