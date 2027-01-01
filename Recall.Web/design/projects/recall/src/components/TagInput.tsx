import { type KeyboardEvent, useId, useRef, useState } from "react";
import { joinTags, splitTags, uniqueTags } from "../tags.ts";
import { IconClose } from "./Icons.tsx";
import styles from "./TagInput.module.css";

type TagInputProps = {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  max?: number;
};

/** Tags as removable chips over the API's comma-separated string (the value stays a string).
 *  Enter, comma or Tab commits the typed tag; Backspace on an empty input removes the last. */
export default function TagInput({
  label = "Tags",
  value,
  onChange,
  hint = undefined,
  max = 200,
}: TagInputProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const tags = uniqueTags(splitTags(value));

  function commit(text: string) {
    const next = uniqueTags([...tags, ...splitTags(text)]);
    setDraft("");
    if (next.length > tags.length) onChange(joinTags(next));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Let Tab move normally. The blur handler commits the tag on the way out.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" || event.key === ",") {
      if (!draft.trim()) return;
      event.preventDefault();
      event.stopPropagation();
      commit(draft);
    } else if (event.key === "Backspace" && !draft && tags.length) {
      onChange(joinTags(tags.slice(0, -1)));
    }
  }

  const over = value.length > max;
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label} <span className={styles.optional}>optional</span>
      </label>
      <div className={styles.box} data-invalid={over ? "true" : undefined}>
        <ul className={styles.list} aria-label="Current tags">
          {tags.map((tag) => (
            <li key={tag} className={styles.tag}>
              <span>{tag}</span>
              <button
                type="button"
                className={styles.remove}
                aria-label={`Remove tag ${tag}`}
                onClick={() => {
                  onChange(joinTags(tags.filter((t) => t !== tag)));
                  input.current?.focus();
                }}
              >
                <IconClose size={14} />
              </button>
            </li>
          ))}
        </ul>
        <input
          ref={input}
          id={id}
          className={styles.input}
          value={draft}
          onChange={(event) => {
            const text = event.target.value;
            if (!text.includes(",")) return setDraft(text);
            // pasted: what stands before the last comma is done, the rest is still being typed
            const cut = text.lastIndexOf(",");
            commit(text.slice(0, cut));
            setDraft(text.slice(cut + 1).trimStart());
          }}
          onKeyDown={onKeyDown}
          onBlur={() => draft.trim() && commit(draft)}
          placeholder={tags.length ? "Add another" : "e.g. http, rest"}
          aria-describedby={`${id}-hint`}
          aria-invalid={over ? "true" : undefined}
        />
      </div>
      <p id={`${id}-hint`} className={over ? styles.error : styles.hint}>
        {over
          ? `Tags are over ${max} characters in total.`
          : (hint ?? "Press Enter or comma after each tag.")}
      </p>
    </div>
  );
}
