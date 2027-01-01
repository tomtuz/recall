import { type RefObject, useLayoutEffect, useRef, useSyncExternalStore } from "react";

const standing = new Set<HTMLDialogElement>(); // the windows open now; one may come before the last has gone
const modalListeners = new Set<() => void>();
let overflow = ""; // the page's own, back when none is left
let locked = false;

function notifyModalChange() {
  for (const tell of modalListeners) tell();
  window.dispatchEvent(new Event("recall-modal-change"));
}

const subscribeModal = (listener: () => void) => {
  modalListeners.add(listener);
  return () => {
    modalListeners.delete(listener);
  };
};

/** Whether any modal <dialog> managed by useModalDialog is currently open. */
export const useModalOpen = (): boolean =>
  useSyncExternalStore(
    subscribeModal,
    () => standing.size > 0,
    () => false,
  );

function hold(dialog: HTMLDialogElement) {
  const root = document.documentElement;
  if (!standing.size) {
    // Only touch <html> overflow when the document itself can scroll; mutating root inline style
    // forces a full-document style recalculation on every modal open and close.
    locked = root.scrollHeight > window.innerHeight + 1 && root.style.overflow !== "hidden";
    if (locked) {
      overflow = root.style.overflow;
      root.style.overflow = "hidden";
    }
  }
  standing.add(dialog);
}

function release(dialog: HTMLDialogElement) {
  standing.delete(dialog);
  if (!standing.size && locked) {
    // studio-allow-global: this is the undo, the page gets its own scrolling back
    document.documentElement.style.overflow = overflow;
    locked = false;
  }
}

type ModalEntry = {
  dialog: HTMLDialogElement;
  close: () => void;
  wanted?: boolean;
};

/** Shows a native <dialog> as a modal while `open`: the browser makes the page inert, the
 *  page stops scrolling, focus moves to its [data-autofocus] element (else the dialog) and
 *  returns to where it was on close. Rerenders never refocus.
 *  Everything is set before showModal, which lays out the whole page: so it does that once. */
export default function useModalDialog(ref: RefObject<HTMLDialogElement | null>, open = true) {
  const shut = useRef<ModalEntry | null>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return undefined;
    // StrictMode runs this twice: the window from the first time still stands
    if (shut.current?.dialog !== dialog) {
      const previous = document.activeElement;
      const target = (dialog.querySelector("[data-autofocus]") as HTMLElement | null) ?? dialog;
      // On PC, focus <dialog> on showModal() and hand focus to [data-autofocus] two frames later
      // so Orca announces both; on touch ((pointer: coarse)), focus immediately inside the tap
      // gesture so iPhone browsers open the software keyboard.
      const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
      const defer = target !== dialog && dialog.hasAttribute("tabindex") && !coarse;
      const first = defer ? dialog : target;
      first.setAttribute("autofocus", "");
      hold(dialog);
      dialog.showModal();
      first.removeAttribute("autofocus");
      notifyModalChange();
      if (document.activeElement !== first) first.focus({ preventScroll: true });
      let raf1 = 0;
      let raf2 = 0;
      if (defer) {
        raf1 = requestAnimationFrame(() => {
          raf2 = requestAnimationFrame(() => {
            if (dialog.isConnected && dialog.open && document.activeElement === dialog) {
              target.focus({ preventScroll: true });
            }
          });
        });
      }
      // Chrome lets a page refuse one Escape; the next closes the window whatever the page says.
      // It comes back, with what stood over it and the field that was in use.
      let asked = false;
      let used = target;
      const onFocus = (event: FocusEvent) => {
        if (event.target instanceof HTMLElement) used = event.target;
      };
      const onCancel = (event: Event) => {
        if (event.target === dialog) asked = !event.cancelable;
      };
      const comeBack = (event: Event) => {
        if (event.target !== dialog || dialog.open || !shut.current?.wanted) return;
        const field = used;
        const over = [...dialog.querySelectorAll<HTMLDialogElement>("dialog[open]")];
        dialog.showModal();
        for (const window of over) {
          window.close();
          window.showModal();
        }
        if (!over.length && field.isConnected) field.focus({ preventScroll: true });
        if (!asked) dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
        asked = false;
      };
      dialog.addEventListener("focusin", onFocus);
      dialog.addEventListener("cancel", onCancel);
      dialog.addEventListener("close", comeBack);
      const close = () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
        dialog.removeEventListener("focusin", onFocus);
        dialog.removeEventListener("cancel", onCancel);
        dialog.removeEventListener("close", comeBack);
        if (dialog.isConnected) dialog.close();
        release(dialog);
        notifyModalChange();
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      };
      shut.current = { dialog, close };
    }
    const mine = shut.current;
    mine.wanted = true;
    return () => {
      mine.wanted = false;
      queueMicrotask(() => {
        if (mine.wanted) return;
        if (shut.current === mine) shut.current = null;
        mine.close();
      });
    };
  }, [ref, open]);
}
