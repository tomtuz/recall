import OliveCottonCard from "../../components/OliveCottonCard.tsx";
import SheetEnd from "../../components/SheetEnd.tsx";
import { useLayouts } from "../layouts.ts";
import surfaceStyles from "./OliveSurface.module.css";
import styles from "./OliveTheme.module.css";

type OliveSurfaceProps = {
  bar?: React.ReactNode;
  narrow?: boolean;
  children?: React.ReactNode;
};

/** Olive flax linen under an Olive page. `narrow`: one viewport-framed sheet of cotton paper
 *  whose inner body scrolls smoothly (account, security, login prompts). A page with a list of its
 *  own (a topic's cards) keeps its title in place and ends that list with the engraving itself. */
export default function OliveSurface({ bar, narrow = false, children }: OliveSurfaceProps) {
  const route = useLayouts()?.route;

  return (
    <div className={styles.surface}>
      {bar}
      {narrow ? (
        <main className={surfaceStyles.narrow}>
          <OliveCottonCard
            className={surfaceStyles.narrowCard}
            innerClassName={surfaceStyles.narrowInner}
          >
            <div className={surfaceStyles.narrowScroll}>
              <div className={surfaceStyles.narrowBody}>{children}</div>
              <SheetEnd art={route?.view === "security" ? "astrolabe" : "quill"} />
            </div>
          </OliveCottonCard>
        </main>
      ) : (
        children
      )}
    </div>
  );
}
