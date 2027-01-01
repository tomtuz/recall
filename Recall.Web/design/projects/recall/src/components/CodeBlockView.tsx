import type { NodeViewProps } from "@tiptap/react";
import { NodeViewContent, NodeViewWrapper } from "@tiptap/react";
import { CODE_LANGUAGES, languageOf } from "../codeColours.ts";
import styles from "./CodeBlockView.module.css";
import CopyButton from "./CopyButton.tsx";

/** A fenced code block while it is written: the same frame, its language a small select. */
export default function CodeBlockView({ node, editor, updateAttributes }: NodeViewProps) {
  const language = languageOf(node.attrs.language);
  const listed = CODE_LANGUAGES.some(([id]) => id === language);
  return (
    <NodeViewWrapper className={styles.block} data-code-block="">
      <div className={styles.head} contentEditable={false}>
        <select
          className={styles.language}
          aria-label="Code language"
          disabled={!editor.isEditable}
          value={language}
          onChange={(event) => updateAttributes({ language: event.target.value || null })}
        >
          {!listed && <option value={language}>{language}</option>}
          {CODE_LANGUAGES.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <CopyButton label="Copy code" text={() => node.textContent} className={styles.copy} />
      </div>
      <pre className={styles.pre} spellCheck={false}>
        <NodeViewContent<"code">
          as="code"
          className={language ? `language-${language}` : undefined}
        />
      </pre>
    </NodeViewWrapper>
  );
}
