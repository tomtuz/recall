import daySmall from "../assets/books/land-day-1200.webp";
import day from "../assets/books/land-day-2400.webp";
import nightSmall from "../assets/books/land-night-1200.webp";
import night from "../assets/books/land-night-2400.webp";
import sizedPicture from "../sizedPicture.ts";
import { swipePages } from "../swipePages.ts";
import styles from "./SiteFooter.module.css";

type SiteFooterProps = {
  links: { today: string; library?: string; study?: string; github?: string };
  signedIn: boolean;
  land?: boolean;
  behind?: boolean;
  compact?: boolean;
  children?: React.ReactNode;
};

type LandProps = { className: string; small: string; large: string };

// a lazy picture that is not displayed is never fetched, so each theme loads only its own
function Land({ className, small, large }: LandProps) {
  return (
    <img
      className={className}
      ref={sizedPicture(
        large,
        `${small} 1200w, ${large} 2400w`,
        "(max-width: 47.99rem) 48rem, 100vw",
      )}
      alt=""
      loading="lazy"
      decoding="async"
      draggable="false"
    />
  );
}

/** The foot of every screen: a painted landscape standing on the page's own ground, by day or by
 *  night, and the links under it (`links.github` only where the app is live). It takes the height
 *  its screen leaves free; with little of it the links go first. behind: under a screen that needs
 *  the whole window (study), only at its sides. land={false}: a chosen backdrop is the setting. */
export default function SiteFooter({
  links,
  signedIn,
  land = true,
  behind = false,
  compact = false,
  children,
}: SiteFooterProps) {
  if (behind && !land) return null;
  // compact: at the end of a list of courses, so that page itself is not one of the links
  const pages = swipePages(signedIn).filter(({ id }) =>
    signedIn ? id !== "stats" && !(compact && id === "library") : (id === "today") === compact,
  );
  const landscape = land && !compact && (
    <div className={styles.land}>
      <Land className={styles.day} small={daySmall} large={day} />
      <Land className={styles.night} small={nightSmall} large={night} />
    </div>
  );
  if (behind)
    return (
      <div className={styles.behind} aria-hidden="true">
        {landscape}
      </div>
    );
  return (
    <footer className={styles.footer} data-page-end="" data-compact={compact || undefined}>
      {landscape}
      <div className={styles.inner}>
        <div className={styles.brand}>
          <span className={styles.name}>Recall</span>
          <span className={styles.meta}>Study cards</span>
        </div>
        {children}
        <nav className={styles.nav} aria-label="Footer">
          {pages.map(({ id, name }) => (
            <a key={id} className={styles.link} href={links[id as keyof typeof links]}>
              {name}
            </a>
          ))}
          {links.github && (
            <a className={styles.link} href={links.github} target="_blank" rel="noreferrer">
              GitHub
            </a>
          )}
        </nav>
      </div>
    </footer>
  );
}
