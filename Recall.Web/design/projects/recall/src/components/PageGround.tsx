import type { GroundPage } from "../themes/pageBackgrounds.ts";
import styles from "./PageGround.module.css";

/** Worn by the theme's root: hands what stands behind the page on to the panels of the page. */
export function groundProps(art: string) {
  const [base, ...cuts] = art.split("+");
  return { className: styles.pictures, "data-ground": base, "data-cuts": cuts.join(" ") };
}

type PageGroundProps = {
  /** a painting or wall with its cut-outs: themes/pageBackgrounds.ts */
  art: string;
  /** which page stands in front of it: each has its own veil, so its words stay readable */
  page?: GroundPage;
};

/** What a learner chose to stand behind a page, all of it. Decoration only. It fills the
 *  positioned page it stands in; the page's own pictures step aside for it (`data-ground`). */
export default function PageGround({ art, page = "account" }: PageGroundProps) {
  const { className, ...data } = groundProps(art);
  return (
    <div
      {...data}
      className={`${className} ${styles.ground}`}
      data-veil={page}
      aria-hidden="true"
    />
  );
}
