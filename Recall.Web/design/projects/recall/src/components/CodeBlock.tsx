import { CODE_LANGUAGES, languageOf, lowlight } from "../codeColours.ts";
import styles from "./CodeBlockView.module.css";
import CopyButton from "./CopyButton.tsx";

type HighlightNode = {
  type: string;
  value?: string;
  properties?: { className?: string[] };
  children?: HighlightNode[];
};

const nameOf = (language: string) =>
  CODE_LANGUAGES.find(([id]) => id === languageOf(language))?.[1] ?? language;

const coloured = (nodes: HighlightNode[]): React.ReactNode[] =>
  nodes.map((node, i) =>
    node.type === "text" ? (
      node.value
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: pieces of one fixed code text, never reordered
      <span key={i} className={node.properties?.className?.join(" ")}>
        {coloured(node.children ?? [])}
      </span>
    ),
  );

// the same code is drawn again when a card is turned or measured: its colours are found once
const known = new Map<string, React.ReactNode[]>();
function linesOf(language: string | null | undefined, code: string) {
  if (!language) return [];
  const key = `${language}\n${code}`;
  const lines =
    known.get(key) ??
    coloured(lowlight.highlight(language, code).children as unknown as HighlightNode[]);
  if (known.size > 200) known.clear();
  known.set(key, lines);
  return lines;
}

/** Code as it is read: its language and a copy button in a slim strip, the coloured lines below. */
export default function CodeBlock({ language, code }: { language?: string | null; code: string }) {
  const lines = linesOf(language, code);
  return (
    <div className={styles.block} data-code-block="">
      <div className={styles.head}>
        <span className={styles.label}>{language ? nameOf(language) : ""}</span>
        <CopyButton label="Copy code" text={() => code} className={styles.copy} />
      </div>
      <pre className={styles.pre}>
        <code className={language ? `language-${language}` : undefined}>
          {lines.length ? lines : code}
        </code>
      </pre>
    </div>
  );
}
