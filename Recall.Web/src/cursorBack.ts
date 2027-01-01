// The cursor's place when a session runs out, and the way back to it after the new log-in.
type Place = { at: HTMLElement; around: HTMLElement[]; select: () => void };
let place: Place | null = null;

function selecting(at: HTMLElement) {
  if (at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement) {
    const { selectionStart: from, selectionEnd: to, selectionDirection: way } = at;
    // a number or a colour has no place in its text
    return () => void (from !== null && at.setSelectionRange(from, to, way ?? undefined));
  }
  const now = at.isContentEditable ? getSelection() : null;
  if (!now?.anchorNode || !now.focusNode) return () => {};
  const { anchorNode, anchorOffset, focusNode, focusOffset } = now;
  return () => {
    if (!at.contains(anchorNode) || !at.contains(focusNode)) return;
    const size = (node: Node) => node.nodeValue?.length ?? node.childNodes.length;
    const [from, to] = [
      Math.min(anchorOffset, size(anchorNode)),
      Math.min(focusOffset, size(focusNode)),
    ];
    getSelection()?.setBaseAndExtent(anchorNode, from, focusNode, to);
  };
}

/** Called before the page is covered: then nothing in it can hold the focus any more. */
export function keepCursor() {
  const at = document.activeElement;
  if (!(at instanceof HTMLElement) || at === document.body) {
    place = null;
    return;
  }
  const around: HTMLElement[] = [];
  for (let el = at.parentElement; el; el = el.parentElement)
    if (el.matches("form, dialog, main")) around.push(el);
  place = { at, around, select: selecting(at) };
}

/** Back to what had the focus; when that is gone, to the form or window around it, never to another
 *  field: on a phone that would open the keyboard unasked. */
export function cursorBack() {
  const was = place;
  place = null;
  if (was?.at.isConnected) {
    was.at.focus({ preventScroll: true });
    if (document.activeElement === was.at) return was.select();
  }
  const open = [...document.querySelectorAll<HTMLElement>("dialog[open]")].at(-1);
  const form = was?.around.find((el) => el.isConnected) ?? open;
  if (!form || form.contains(document.activeElement)) return;
  if (!form.hasAttribute("tabindex")) form.tabIndex = -1;
  form.focus({ preventScroll: true });
}
