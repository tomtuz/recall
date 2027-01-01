import { memo, Suspense, useEffect } from "react";
import { RichTextRendered, warmRich } from "../lazyCards.ts";
import PartGuard from "./PartGuard.tsx";
import prose from "./RichProse.module.css";

// Text without Markdown syntax renders directly as plain text without loading anything.
const PLAIN = /^(?![-+>#]|\d+\.\s)[^*_=`$![\]~<\\\n]*$/;

// Shown while the renderer loads: the words without their Markdown signs, bold already bold, so
// neither the signs nor a different line break flash by.
const bare = (value: string) =>
  value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/==|~~|`/g, "")
    .split("**")
    // biome-ignore lint/suspicious/noArrayIndexKey: pieces of one fixed text, never reordered
    .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

type RichTextProps = {
  value?: string;
  className?: string;
};

/** Card text as it is studied: plain text stays instant; rich Markdown loads its renderer. */
function RichTextInner({ value = "", className = "" }: RichTextProps) {
  const plain = (text: React.ReactNode) => (
    <div className={`${prose.prose} ${className}`.trim()}>
      <p>{text}</p>
    </div>
  );
  const simple = PLAIN.test(value);
  useEffect(() => {
    if (!simple) warmRich(value);
  }, [simple, value]);
  if (simple) return plain(value);
  const words = plain(bare(value));
  return (
    <PartGuard lost={() => words}>
      <Suspense fallback={words}>
        <RichTextRendered value={value} className={className} />
      </Suspense>
    </PartGuard>
  );
}

const RichText = memo(RichTextInner);

export default RichText;
