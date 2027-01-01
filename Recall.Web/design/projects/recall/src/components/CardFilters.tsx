import Button from "./Button.tsx";
import styles from "./CardFilters.module.css";
import { IconMore } from "./Icons.tsx";
import Menu, { type MenuItem } from "./Menu.tsx";
import SearchField from "./SearchField.tsx";
import Segmented from "./Segmented.tsx";
import Switch from "./Switch.tsx";

export type CardFilterValue = { text: string; state: string; due: boolean };
export const NO_FILTERS: CardFilterValue = { text: "", state: "", due: false };
const STATES = [
  { value: "", label: "All" },
  { value: "New", label: "New" },
  { value: "Learning", label: "Learning" },
  { value: "Review", label: "Review" },
];

type CardFiltersProps = {
  value: CardFilterValue;
  onChange: (next: CardFilterValue) => void;
  progress?: boolean;
  shown?: number;
  total?: number;
  line?: boolean;
  more?: MenuItem[];
};

/** Narrow a topic's cards. State and "Due now" are progress filters, offered only to the
 *  course owner (the API refuses them for anyone else). The result count is announced.
 *  line: a search and a menu for a phone's ThumbRow; `more` are the page's own items in it. */
export default function CardFilters({
  value,
  onChange,
  progress = false,
  shown = undefined,
  total = undefined,
  line = false,
  more = [],
}: CardFiltersProps) {
  const active = value.text || value.state || value.due;
  if (line) {
    const states = STATES.map((s) => ({
      label: s.value ? s.label : "All cards",
      checked: s.value === value.state,
      onSelect: () => onChange({ ...value, state: s.value }),
    }));
    const due = {
      label: "Due now",
      checked: value.due,
      onSelect: () => onChange({ ...value, due: !value.due }),
    };
    const items = [
      ...(progress ? [...states, { separator: true }, due] : []),
      ...(progress && more.length ? [{ separator: true }] : []),
      ...more,
    ];
    return (
      <>
        <SearchField
          label="Find cards by text or tag"
          placeholder="Find a card"
          value={value.text}
          onChange={(text: string) => onChange({ ...value, text })}
        />
        {items.length > 0 && (
          <Menu label="Filter and more" trigger={<IconMore />} align="end" items={items} />
        )}
      </>
    );
  }
  return (
    <fieldset className={styles.bar}>
      <legend className="sr-only">Filter cards</legend>
      <SearchField
        label="Find cards by text or tag"
        placeholder="Find a card or #tag"
        value={value.text}
        onChange={(text: string) => onChange({ ...value, text })}
        className={styles.search}
      />
      {progress && (
        <Segmented
          label="Card state"
          size="sm"
          options={STATES}
          value={value.state}
          onChange={(state: string) => onChange({ ...value, state })}
          className={styles.state}
        />
      )}
      {progress && (
        <Switch
          label="Due now"
          checked={value.due}
          onChange={(due: boolean) => onChange({ ...value, due })}
        />
      )}
      <p className={styles.count} aria-live="polite">
        {active ? `${shown} of ${total}` : `${total} ${total === 1 ? "card" : "cards"}`}
      </p>
      {active && (
        <Button variant="ghost" size="sm" onClick={() => onChange(NO_FILTERS)}>
          Clear
        </Button>
      )}
    </fieldset>
  );
}
