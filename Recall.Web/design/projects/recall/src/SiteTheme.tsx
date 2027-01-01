import { type CSSProperties, type ReactNode, useLayoutEffect, useRef } from "react";
import books from "./books.module.css";
import type { CardSize } from "./cardSize.ts";
import PageGround, { groundProps } from "./components/PageGround.tsx";
import Scene from "./components/Scene.tsx";
import useStudyMotion from "./components/useStudyMotion.ts";
import paints from "./paints.module.css";
import phonePictures from "./phonePictures.module.css";
import switchStyles from "./SiteTheme.module.css";
import textSizes from "./textSize.module.css";
import { useTextSize } from "./textSize.ts";
import styles from "./theme.module.css";
import { pageColorVars } from "./themeAppearance.ts";
import type { ResolvedThemeSettings } from "./themeSettings.ts";
import type { GroundPage } from "./themes/pageBackgrounds.ts";
import useFontPair from "./useFontPair.ts";
import useMedia from "./useMedia.ts";
import useStudySession, { type StudyPreviewOptions } from "./useStudySession.ts";

/** Restyles `el` now with transitions held, then lets them run again. */
function switchAtOnce(el: HTMLElement | null) {
  if (!el) return;
  el.classList.add(switchStyles.switching);
  void getComputedStyle(el).color; // forces the restyle
  setTimeout(() => el.classList.remove(switchStyles.switching), 0);
}

type RecallThemeProps = {
  theme?: string;
  dark?: string;
  palette?: string;
  design?: string;
  fonts?: string;
  ground?: string;
  groundPage?: GroundPage;
  room?: string;
  card?: CardSize;
  appearance?: ResolvedThemeSettings;
  className?: string;
  children?: ReactNode;
};

/** Scopes Recall's tokens and fonts. theme: system (follows the OS) · light · dark.
 *  dark: which dark it is, charcoal (default) or forest. palette: books (default) or another of useLook.ts.
 *  design: a painted theme (themes/look.ts) worn over them.
 *  ground: a painting the learner put behind the page (PageGround.tsx).
 *  room: a wall stands behind the page (Room.tsx), which then paints no ground of its own.
 *  card: the size the owner gave the card of this page.
 *  fonts: another font pair (fonts.ts) than the usual one.
 *  A change of any of them (or of the OS scheme while on system) switches at once. */
export default function RecallTheme({
  theme = "light",
  dark = "charcoal",
  palette = "books",
  design = undefined,
  fonts = undefined,
  ground = undefined,
  groundPage = undefined,
  room = undefined,
  card = undefined,
  appearance,
  className = "",
  children,
}: RecallThemeProps) {
  const root = useRef<HTMLDivElement | null>(null);
  const session = useStudySession();
  useStudyMotion(root, session);
  const motion: StudyPreviewOptions["motion"] = session?.motion;
  const reduce = useMedia("(prefers-reduced-motion: reduce)");
  const pair = useFontPair(fonts);
  const size = useTextSize();
  const key = `${theme}/${dark}/${palette}/${design ?? ""}/${fonts ?? ""}/${pair}/${size}`;
  const last = useRef(key);
  useLayoutEffect(() => {
    if (key !== last.current) switchAtOnce(root.current);
    last.current = key;
  }, [key]);
  // listening from the commit on, so an OS change right after choosing System is caught too
  useLayoutEffect(() => {
    if (theme !== "system") return undefined;
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => switchAtOnce(root.current);
    scheme.addEventListener("change", onChange);
    return () => scheme.removeEventListener("change", onChange);
  }, [theme]);
  const vars: Record<string, string> = {};
  if (motion) {
    vars["--prompt-size"] = `${motion.size}%`;
    const instant = motion.effect === "Instant" || (motion.effect && reduce);
    vars["--lift"] = instant ? "0ms" : `${motion.duration}ms`;
    vars["--answer-wait"] = instant
      ? "0ms"
      : `${motion.wait ?? Math.round(((motion.duration ?? 0) * 3) / 7)}ms`;
    if (instant || motion.fade != null) vars["--fade"] = instant ? "0ms" : `${motion.fade}ms`;
  }
  if (card?.w) vars["--own-card-w"] = `${card.w / 16}rem`;
  if (card?.h) vars["--own-card-h"] = `${card.h / 16}rem`;
  Object.assign(vars, pageColorVars(appearance, theme));
  const worn = ground ? groundProps(ground) : undefined;
  const set = appearance?.background;
  const study = appearance?.page === "study" || appearance?.page === "summary";
  const scene = !study && set?.startsWith("scene:") ? set.slice(6) : undefined;
  if (set) {
    vars.background = "var(--rc-bg)";
    vars["--t-land"] = "none";
  }
  return (
    <div
      ref={root}
      className={`${styles.theme} ${paints.paints} ${phonePictures.pictures} ${textSizes.size} ${switchStyles.scrollers} ${worn ? `${switchStyles.grounded} ${worn?.className}` : ""} ${pair} ${palette === "books" ? books.books : ""} ${className}`.trim()}
      data-theme={theme}
      data-dark={dark}
      data-palette={palette}
      data-design={design}
      data-resolved-theme={
        import.meta.env.DEV && appearance && location.search.includes("themeProof=1")
          ? JSON.stringify(appearance)
          : undefined
      }
      data-ground={worn?.["data-ground"]}
      data-cuts={worn?.["data-cuts"]}
      data-room={room || undefined}
      data-theme-background={set || undefined}
      style={Object.keys(vars).length ? (vars as CSSProperties) : undefined}
      data-fonts={fonts}
      data-text={size}
    >
      {ground && <PageGround art={ground} page={groundPage} />}
      {scene && <Scene art={`mix-${scene}`} />}
      {children}
    </div>
  );
}
