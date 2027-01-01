import { useFrontAppearance } from "../themes/frontAppearance.ts";
import OwlMark from "./OwlMark.tsx";
import Wordmark from "./Wordmark.tsx";

export function LogoArt({
  dot,
  markClass,
  wordClass,
}: {
  dot?: string;
  markClass?: string;
  wordClass?: string;
}) {
  return (
    <>
      <OwlMark className={markClass} />
      <Wordmark dot={dot} className={wordClass} />
    </>
  );
}

export default function RecallLogo({
  href,
  className,
  markClass,
  wordClass,
}: {
  href: string;
  className: string;
  markClass: string;
  wordClass: string;
}) {
  const front = useFrontAppearance();
  return (
    <a className={className} href={href} aria-label="Recall" data-logo="recall-owl">
      <LogoArt dot={front?.logo || undefined} markClass={markClass} wordClass={wordClass} />
    </a>
  );
}
