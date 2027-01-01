import { type ReactNode, Suspense } from "react";
import Dialog from "./Dialog.tsx";
import PartGuard from "./PartGuard.tsx";

type DialogSlotProps = {
  /** which dialog is asked for; nothing while none is */
  at?: string;
  onClose: () => void;
  children: ReactNode;
};

/** Where a dialog that is fetched when asked for appears; always drawn, empty or not. Ask for one
 *  in a transition: it then opens as soon as it is here. React holds anything that has shown a
 *  placeholder back for 300 ms. One that does not arrive says so in a dialog of its own. */
export default function DialogSlot({ at, onClose, children }: DialogSlotProps) {
  const lost = (note: ReactNode) =>
    at ? (
      <Dialog title="This part did not load" hideTitle size="sm" onRequestClose={onClose}>
        {note}
      </Dialog>
    ) : null;
  return (
    <PartGuard at={at} lost={lost}>
      <Suspense fallback={null}>{children}</Suspense>
    </PartGuard>
  );
}
