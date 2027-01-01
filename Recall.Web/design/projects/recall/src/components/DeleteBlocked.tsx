import Button from "./Button.tsx";
import styles from "./ConfirmDialog.module.css";
import Dialog from "./Dialog.tsx";

type DeleteBlockedProps = {
  title: string;
  what: string;
  /** what is still in it, one word */
  inside: string;
  left: number;
  /** whose course it is, when it is not the viewer's */
  owner?: string;
  /** the page that shows them */
  to: string;
  onClose: () => void;
};

/** A course with topics and a topic with cards stay: said before anybody presses Delete, with the
 *  way to what has to go first. */
export default function DeleteBlocked(props: DeleteBlockedProps) {
  const { title, what, inside, left, owner, to, onClose } = props;
  const one = left === 1;
  return (
    <Dialog
      size="sm"
      title={`Delete “${title}”?`}
      onRequestClose={onClose}
      footer={
        <>
          <Button variant="quiet" onClick={onClose} data-autofocus>
            Cancel
          </Button>
          <Button variant="danger" disabled>
            Delete
          </Button>
        </>
      }
    >
      <div className={styles.body}>
        {owner && <p>This course belongs to {owner}.</p>}
        <p>
          {`This ${what} still has ${left} ${one ? inside : `${inside}s`}. `}
          {`It can be deleted once ${one ? `that ${inside} is` : "they are"} gone.`}
        </p>
        <div>
          <Button variant="quiet" href={to} onClick={onClose}>
            {`Open the ${one ? inside : `${inside}s`}`}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
