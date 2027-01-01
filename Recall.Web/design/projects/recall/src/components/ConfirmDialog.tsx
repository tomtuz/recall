import Button from "./Button.tsx";
import styles from "./ConfirmDialog.module.css";
import Dialog from "./Dialog.tsx";

type ConfirmDialogProps = {
  title: React.ReactNode;
  children?: React.ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  error?: string;
};

/** Destructive confirmation. Focus starts on Cancel; the danger button names the action. */
export default function ConfirmDialog({
  title,
  children,
  confirmLabel = "Delete",
  onConfirm,
  onCancel,
  busy = false,
  error = "",
}: ConfirmDialogProps) {
  const cancel = () => busy || onCancel(); // what is being deleted is waited for
  return (
    <Dialog
      size="sm"
      title={title}
      onRequestClose={cancel}
      footer={
        <>
          <Button variant="quiet" onClick={cancel} data-autofocus>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm} busy={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className={styles.body}>{children}</div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}
