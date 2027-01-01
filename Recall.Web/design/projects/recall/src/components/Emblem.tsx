import type { CSSProperties } from "react";
import { emblemSrc } from "../courseIcons.ts";
import styles from "./Emblem.module.css";

type EmblemProps = {
  id: string;
  large?: boolean;
  phoneSmall?: boolean;
  gilt?: boolean;
  className?: string;
};

/** One engraved emblem, printed in the text's colour (or in gilt) at the size of its box.
 *  Decorative. `large` takes the big cut, for headers and covers; `phoneSmall` keeps the 160 px
 *  cut on narrow screens where the stamp is small. */
export default function Emblem({
  id,
  large = false,
  phoneSmall = false,
  gilt = false,
  className = "",
}: EmblemProps) {
  const style = {
    "--art": `url("${emblemSrc(id, large) ?? ""}")`,
    ...(large && phoneSmall ? { "--art-phone": `url("${emblemSrc(id, false) ?? ""}")` } : {}),
  } as CSSProperties;
  return (
    <span
      className={`${styles.emblem} ${className}`.trim()}
      data-gilt={gilt || undefined}
      style={style}
      aria-hidden="true"
    />
  );
}
