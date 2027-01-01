import { useState } from "react";
import { saveTextSize, TEXT_SIZES, useTextSize } from "../textSize.ts";
import Segmented from "./Segmented.tsx";
import styles from "./TextSize.module.css";

type TextSizeProps = {
  /** told whether this browser keeps the choice */
  onSaved?: (kept: boolean) => void;
  preview?: boolean;
  compact?: boolean;
};

/** The size of Recall's letters, four steps from small to largest, each drawn as large as it is.
 *  It applies at once. */
export default function TextSize({ onSaved, preview, compact }: TextSizeProps) {
  const saved = useTextSize();
  const [sample, setSample] = useState(saved);
  const size = preview ? sample : saved;
  return (
    <div className={styles.size} data-compact={compact || undefined}>
      {!compact && (
        <span className={styles.legend}>
          <span aria-hidden="true">Size</span>
          <span className={styles.now}>
            {TEXT_SIZES.find(({ value }) => value === size)?.label}
          </span>
        </span>
      )}
      <Segmented
        iconOnly
        label="Text size"
        value={size}
        onChange={(next) => {
          if (preview) return setSample(next);
          const kept = saveTextSize(next);
          onSaved?.(kept);
        }}
        options={TEXT_SIZES.map((option) => ({
          ...option,
          icon: (
            <span className={styles.letters} data-step={option.value} aria-hidden="true">
              {compact ? "A" : "Aa"}
            </span>
          ),
        }))}
      />
    </div>
  );
}
