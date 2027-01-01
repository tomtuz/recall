// Somebody has just logged in. The web app then starts the page afresh for the other account, and
// the focus with it: the word is kept in this tab so the new page can take the focus to its heading.
const NAME = "recall.cameIn";

/** Said before the log-in is sent, for the page may be gone before the answer is read; taken back
 *  when it fails, and once the heading has the focus. */
export function comingIn(coming: boolean) {
  try {
    if (coming) sessionStorage.setItem(NAME, "1");
    else sessionStorage.removeItem(NAME);
  } catch {
    // no storage: the focus stays at the top of the page
  }
}

export function cameIn(): boolean {
  try {
    return sessionStorage.getItem(NAME) !== null;
  } catch {
    return false;
  }
}
