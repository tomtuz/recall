import { useEffect, useState } from "react";
import a11y from "../a11y.module.css";

const REST = 600; // ms

/** Words for the screen reader alone. They come once the page has stood still a moment: Orca drops
 *  a message that arrives in one burst with other changes. */
export default function Spoken({ words }: { words: string }) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSaid(words), words ? REST : 0);
    return () => clearTimeout(timer);
  }, [words]);
  return (
    <p className={a11y.srOnly} role="status" aria-live="polite">
      {said}
    </p>
  );
}
