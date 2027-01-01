import astrolabeGold from "../../assets/themes/ornament-astrolabe-seal-gold.webp";
import owlBookplateGold from "../../assets/themes/ornament-owl-bookplate-gold.webp";
import { useLayouts } from "../layouts.ts";
import styles from "./CharcoalTheme.module.css";

type CharcoalSurfaceProps = {
  bar?: React.ReactNode;
  narrow?: boolean;
  children?: React.ReactNode;
};

/** Obsidian bookcloth under a Charcoal page. `narrow`: a page of one column (login, account). */
export default function CharcoalSurface({ bar, narrow = false, children }: CharcoalSurfaceProps) {
  const isProfile = useLayouts()?.route.view === "profile";
  const watermarkSrc = isProfile ? owlBookplateGold : astrolabeGold;

  return (
    <div className={styles.surface}>
      {bar}
      {narrow ? (
        <div className={styles.narrowStage}>
          <img
            src={watermarkSrc}
            alt=""
            aria-hidden="true"
            className={styles.narrowWatermark}
            decoding="async"
          />
          <main className={styles.narrow} data-charcoal-narrow="true">
            {children}
          </main>
        </div>
      ) : (
        children
      )}
    </div>
  );
}
