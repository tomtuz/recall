const FIELD =
  'input:not([type="file"], [type="checkbox"], [type="radio"]), textarea, select, [contenteditable="true"]';

/** Somebody writes in another field than `from`. An answer that comes late must then leave the cursor
 *  where it is: the next keys would land in a field nobody looks at. */
export function writingElsewhere(from?: Element | null) {
  const at = document.activeElement;
  return at !== null && at !== from && at.matches(FIELD);
}
