import {
  type ChangeEventHandler,
  forwardRef,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  useId,
} from "react";
import styles from "./Field.module.css";

type FieldOption = { value: string | number; label: string };
export type FieldProps = Omit<HTMLAttributes<HTMLElement>, "id" | "className" | "onChange"> & {
  label?: ReactNode;
  as?: "input" | "textarea" | "select" | string;
  hint?: ReactNode;
  error?: ReactNode;
  max?: number;
  optional?: boolean;
  required?: boolean;
  labelHidden?: boolean;
  options?: FieldOption[];
  value?: string | number;
  className?: string;
  controlClassName?: string;
  id?: string;
  type?: string;
  rows?: number;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  autoComplete?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  spellCheck?: boolean | "true" | "false";
  onChange?: ChangeEventHandler<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>;
  "data-autofocus"?: boolean | string;
};

/** Labelled text input, textarea or select with hint, error and a soft character counter.
 *  The counter never truncates: over-limit text stays editable and shows an error instead.
 *  `labelHidden` keeps the label for assistive tech only (e.g. the quick-add composer). */
const Field = forwardRef<HTMLElement, FieldProps>(function Field(
  {
    label,
    as = "input",
    hint,
    error,
    max,
    optional = false,
    required = false,
    labelHidden = false,
    options = [],
    value = "",
    className = "",
    controlClassName = "",
    id: idProp,
    ...rest
  },
  ref,
) {
  const auto = useId();
  const id = idProp ?? `field-${auto}`;
  const hintId = hint && !error ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const countId = max ? `${id}-count` : undefined;
  const length = String(value ?? "").length;
  const over = max != null && length > max;
  const described = [errorId, hintId, countId].filter(Boolean).join(" ") || undefined;
  const common = {
    id,
    value,
    className: `${styles.control} ${controlClassName}`.trim(),
    "aria-invalid": error || over ? ("true" as const) : undefined,
    "aria-describedby": described,
    "aria-required": required ? ("true" as const) : undefined,
    ...rest,
  };

  let control: ReactNode;
  if (as === "textarea")
    control = <textarea {...common} ref={ref as Ref<HTMLTextAreaElement>} data-kind="textarea" />;
  else if (as === "select") {
    control = (
      <select {...common} ref={ref as Ref<HTMLSelectElement>} data-kind="select">
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  } else control = <input {...common} ref={ref as Ref<HTMLInputElement>} data-kind="input" />;

  return (
    <div className={`${styles.field} ${className}`.trim()}>
      <div className={labelHidden ? styles.srOnly : styles.labelRow}>
        <label htmlFor={id} className={styles.label}>
          {label}
          {required && (
            <span className={styles.required} aria-hidden="true">
              {" "}
              *
            </span>
          )}
          {optional && <span className={styles.optional}> optional</span>}
        </label>
      </div>
      {control}
      {(error || hint || max) && (
        <div className={styles.meta}>
          {error ? (
            <p id={errorId} className={styles.error}>
              {error}
            </p>
          ) : hint ? (
            <p id={hintId} className={styles.hint}>
              {hint}
            </p>
          ) : (
            <span />
          )}
          {max && (
            <span id={countId} className={styles.count} data-over={over ? "true" : undefined}>
              {length}/{max}
            </span>
          )}
        </div>
      )}
    </div>
  );
});

export default Field;
