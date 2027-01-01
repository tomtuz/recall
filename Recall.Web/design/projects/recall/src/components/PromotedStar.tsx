import { IconStar } from "./Icons.tsx";
import { PROMOTED } from "./PromotedMark.tsx";
import styles from "./PromotedStar.module.css";

/** In a row of courses: the promoted mark as small as a letter, before who the course is by.
 *  Its word is its name and a hint on hover. It lies over the row's own link, so it leads to the
 *  same place. */
export default function PromotedStar({ href }: { href: string }) {
  return (
    <a className={styles.star} href={href} title={PROMOTED} aria-label={PROMOTED} tabIndex={-1}>
      <IconStar size="0.7em" />
    </a>
  );
}
