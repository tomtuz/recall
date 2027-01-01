import { useId, useRef, useState } from "react";
import { writingElsewhere } from "../writingElsewhere.ts";
import Button from "./Button.tsx";
import { IconPlus } from "./Icons.tsx";
import styles from "./InlineCreate.module.css";

type InlineCreateProps = {
  label: string;
  placeholder?: string;
  onCreate: (title: string) => Promise<true | string> | true | string;
  max?: number;
};

/** Create something by typing its name where it will appear (e.g. a new topic at the end
 *  of the list). Enter adds and keeps the field ready for the next one; Escape clears.
 *  `onCreate(title)` returns true when stored, or an error message to show. */
export default function InlineCreate({
  label,
  placeholder,
  onCreate,
  max = 200,
}: InlineCreateProps) {
  const id = useId();
  const input = useRef<HTMLInputElement | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const title = value.trim();
    if (!title) {
      setError(`Type a name first.`);
      input.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const result = await onCreate(title);
      // The next title may already be in the field when the save finishes.
      if (input.current?.value !== value) return;
      if (result === true) {
        setValue("");
        setError("");
      } else setError(result || "Could not add it.");
      if (!writingElsewhere(input.current)) input.current.focus();
    } catch {
      if (input.current?.value === value) setError("Could not add it. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className={styles.form}
      onSubmit={submit}
      noValidate
      data-ready={value.trim() ? "true" : undefined}
      data-wrong={error ? "true" : undefined}
    >
      <label htmlFor={id} className={styles.field}>
        <span className={styles.srOnly}>{label}</span>
        <span className={styles.plus} aria-hidden="true">
          <IconPlus size={16} />
        </span>
      </label>
      <input
        ref={input}
        id={id}
        className={styles.input}
        value={value}
        maxLength={max}
        placeholder={placeholder}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => {
          setValue(event.target.value);
          if (error) setError("");
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && (value || error) && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            setValue("");
            setError("");
          }
        }}
      />
      {/* always in its place, so the row never jumps; it comes forward with the first letter */}
      <Button
        type="submit"
        variant="strong"
        size="sm"
        className={styles.add}
        busy={saving}
        disabled={!value.trim()}
        tabIndex={value.trim() ? undefined : -1}
      >
        Add
      </Button>
      {error && (
        <p id={`${id}-error`} className={styles.error} role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
