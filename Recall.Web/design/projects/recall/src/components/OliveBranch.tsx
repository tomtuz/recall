import cornerSmall from "../assets/books/branch-corner-480.webp";
import corner from "../assets/books/branch-corner-960.webp";
import sideSmall from "../assets/books/branch-side-480.webp";
import side from "../assets/books/branch-side-960.webp";
import sizedPicture from "../sizedPicture.ts";
import styles from "./OliveBranch.module.css";

const ART = { corner: [corner, cornerSmall], side: [side, sideSmall] } as const;

type OliveBranchProps = {
  from?: keyof typeof ART;
  className?: string;
};

/** A painted olive branch growing in over the page's edge, above panels and books. Decoration
 *  only: it never takes a click, and it sways once as the screen arrives.
 *  from: corner (top right) · side (left edge). `className` places and sizes it. */
export default function OliveBranch({ from = "corner", className = "" }: OliveBranchProps) {
  const [large, small] = ART[from];
  return (
    <span className={`${styles.branch} ${className}`.trim()} data-from={from} aria-hidden="true">
      <img
        ref={sizedPicture(
          large,
          `${small} 480w, ${large} 960w`,
          "(max-width: 47.99rem) 12rem, 26rem",
        )}
        alt=""
        loading="lazy"
        decoding="async"
        draggable="false"
      />
    </span>
  );
}
