type Option = { value?: string | number; label: string; options?: Option[] };

/** One row of the studio's review box; the design describes its own settings in this shape. */
export type ReviewSetting = {
  label: string;
  as?: "select" | "choice" | "range" | "more" | "action";
  disabled?: boolean;
  note?: string;
  value?: string | number;
  options?: Option[] | Record<string, unknown>;
  onChange?: (value: string | number) => void;
  settings?: ReviewSetting[];
  wheel?: boolean;
  hint?: string;
};
