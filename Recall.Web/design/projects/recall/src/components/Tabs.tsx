import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";
import useSlide from "./slide.ts";
import styles from "./Tabs.module.css";

type TabItem = {
  id: string;
  label: ReactNode;
  count?: number | null;
  invalid?: boolean;
};

type TabsProps = {
  label: string;
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
  variant?: string;
  end?: ReactNode;
  className?: string;
  panelClassName?: string;
  children?: ReactNode;
};

/** APG tabs with automatic activation: arrows wrap, Home/End jump, one tab stop.
 *  Renders the active panel around `children`. Items may carry a `count` badge and an
 *  `invalid` flag (adds "contains errors" to the name plus a visible marker); on a narrow bar
 *  only the label shortens, so both stay visible. variant: underline (page sections) · window
 *  (document-style editor tabs). */
export default function Tabs({
  label,
  items,
  value,
  onChange,
  variant = "underline",
  end = null,
  className = "",
  panelClassName = "",
  children,
}: TabsProps) {
  const base = useId();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const index = Math.max(
    0,
    items.findIndex((item) => item.id === value),
  );
  const [first, setFirst] = useState<string | null>(value);
  if (first !== null && first !== value) setFirst(null); // turned at least once
  const list = useRef<HTMLDivElement | null>(null);
  useSlide(list, base, items[index].id);
  const tabId = (id: string) => `${base}-tab-${id}`;
  const panelId = (id: string) => `${base}-panel-${id}`;

  function select(i: number) {
    const next = items[(i + items.length) % items.length];
    onChange(next.id);
    refs.current[next.id]?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    const keys: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: items.length - 1,
    };
    if (!(event.key in keys)) return;
    event.preventDefault();
    select(keys[event.key]);
  }

  return (
    <div className={`${styles.tabs} ${className}`.trim()} data-variant={variant}>
      <div className={styles.bar}>
        <div
          ref={list}
          role="tablist"
          aria-label={label}
          className={styles.list}
          onKeyDown={onKeyDown}
        >
          {items.map((item) => {
            const selected = item.id === items[index].id;
            return (
              <button
                key={item.id}
                ref={(node) => {
                  refs.current[item.id] = node;
                }}
                type="button"
                role="tab"
                id={tabId(item.id)}
                aria-selected={selected}
                aria-controls={panelId(item.id)}
                tabIndex={selected ? 0 : -1}
                className={styles.tab}
                data-slide={item.id}
                data-invalid={item.invalid ? "true" : undefined}
                onClick={() => onChange(item.id)}
              >
                <span className={styles.label}>{item.label}</span>
                {item.count != null && <span className={styles.count}>{item.count}</span>}
                {item.invalid && (
                  <>
                    <span className={styles.marker} aria-hidden="true" />
                    <span className={styles.srOnly}>, contains errors</span>
                  </>
                )}
              </button>
            );
          })}
        </div>
        {end && <div className={styles.end}>{end}</div>}
      </div>
      <div
        role="tabpanel"
        id={panelId(items[index].id)}
        aria-labelledby={tabId(items[index].id)}
        className={`${styles.panel} ${panelClassName}`.trim()}
        data-turned={first === null || undefined}
      >
        {children}
      </div>
    </div>
  );
}
