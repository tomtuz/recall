import Button from "./Button.tsx";
import styles from "./PageNotes.module.css";

type PageNotesProps = {
  offline?: boolean;
  error?: string;
  onRetry?: () => void;
};

/** What the whole app has to say, on a strip under the page in every theme: Recall works without
 *  the server for now, or something is wrong with the server, which then is all it says. */
export default function PageNotes({ offline = false, error, onRetry }: PageNotesProps) {
  if (!offline && !error) return null;
  return (
    <div className={styles.notes}>
      {offline && !error && (
        <div role="status">
          <div className={styles.note}>
            Offline. You study from this device; ratings are sent when Recall reaches the server.
          </div>
        </div>
      )}
      {error && (
        <div role="alert">
          <div className={styles.note} data-failed="">
            <span>{error}</span>
            {onRetry && (
              <Button variant="quiet" size="sm" onClick={onRetry}>
                Try again
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
