import styles from "./SheetEnd.module.css";

type SheetEndProps = { art?: "quill" | "astrolabe" };

/** The engraving that closes a sheet of paper, between two fine gold lines. At the end of a list
 *  it scrolls with the list and stands at the sheet's foot while the list is short. Only Olive's
 *  pages are such sheets; the other themes show nothing here. */
export default function SheetEnd({ art = "quill" }: SheetEndProps) {
  return (
    <div className={styles.end} data-sheet-end="" aria-hidden="true">
      <span className={styles.art} data-art={art} />
    </div>
  );
}
