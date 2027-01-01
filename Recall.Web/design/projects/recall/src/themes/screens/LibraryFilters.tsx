import SearchField from "../../components/SearchField.tsx";
import Segmented from "../../components/Segmented.tsx";
import ThumbRow from "../../components/ThumbRow.tsx";
import styles from "./LibraryFilters.module.css";

type LibraryFiltersProps = {
  scope: string;
  search: string;
  onTab: (tab: string) => void;
  onSearch: (text: string) => void;
  /** a guest has no decks of their own to choose */
  guest?: boolean;
  className?: string;
};

/** Whose decks, and the search in them: over the list, and on a phone in the row by the thumb. */
export default function LibraryFilters({
  scope,
  search,
  onTab,
  onSearch,
  guest = false,
  className = "",
}: LibraryFiltersProps) {
  return (
    <ThumbRow className={`${styles.filters} ${className}`}>
      {!guest && (
        <Segmented
          label="Whose decks"
          size="sm"
          value={scope}
          onChange={onTab}
          options={[
            { value: "mine", label: "My decks" },
            { value: "others", label: "Explore" },
          ]}
        />
      )}
      <SearchField
        label="Search decks"
        placeholder="Search"
        value={search}
        onChange={onSearch}
        className={styles.search}
      />
    </ThumbRow>
  );
}
