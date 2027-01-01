import { useId, useRef } from "react";
import { IconClose, IconSearch } from "./Icons.tsx";
import styles from "./SearchField.module.css";

type SearchFieldProps = {
  label: string;
  showLabel?: boolean;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  [key: string]: unknown;
};

/** Search box with a label, a leading icon and a clear button.
 *  Escape clears too. Debouncing belongs to the caller (it owns the request). */
export default function SearchField({
  label,
  showLabel = false,
  value,
  onChange,
  placeholder = undefined,
  className = "",
  ...rest
}: SearchFieldProps) {
  const input = useRef<HTMLInputElement | null>(null);
  const id = useId();
  return (
    <search className={`${styles.wrap} ${className}`.trim()} aria-label={label}>
      {showLabel && (
        <label htmlFor={id} className={styles.label}>
          {label}
        </label>
      )}
      <div className={styles.search}>
        <IconSearch className={styles.icon} />
        <input
          id={id}
          ref={input}
          type="search"
          className={styles.input}
          aria-label={showLabel ? undefined : label}
          placeholder={placeholder ?? label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && value) {
              event.stopPropagation();
              onChange("");
            }
          }}
          {...rest}
        />
        {value && (
          <button
            type="button"
            className={styles.clear}
            aria-label="Clear search"
            onClick={() => {
              onChange("");
              input.current?.focus();
            }}
          >
            <IconClose size={16} />
          </button>
        )}
      </div>
    </search>
  );
}
