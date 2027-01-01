import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { samePage } from "../route.ts";
import type { Toasts } from "../toasts.ts";
import useTabs from "../useTabs.ts";
import IconButton from "./IconButton.tsx";
import { IconAlert, IconCheck, IconClose } from "./Icons.tsx";
import styles from "./ToastRegion.module.css";

type ToastMessage = {
  id: string | number;
  text: React.ReactNode;
  tone?: string;
  /** a card was skipped: said in one small line above it */
  skipped?: boolean;
  /** said in that same line, for as long as any other */
  quiet?: boolean;
  action?: { label: string; onSelect: () => void };
};

type Dismiss = (id: ToastMessage["id"]) => void;
type ToastProps = { toast: ToastMessage; onDismiss: Dismiss; timed: boolean; old: boolean };
type ToastRegionProps = { toasts: ToastMessage[]; onDismiss: Dismiss; preview?: boolean };

// Undo-style toasts get longer to act on; errors stay until dismissed.
const LIFETIME = { plain: 4200, action: 9000, skipped: 3000 };

function Toast({ toast, onDismiss, timed, old }: ToastProps) {
  const [faded, setLeaving] = useState(false); // it fades out, then is dismissed
  const [at, setAt] = useState(toast.id); // the word for a skipped card stays and speaks of the newest
  if (at !== toast.id) {
    setAt(toast.id);
    setLeaving(false);
  }
  const leaving = old || faded;
  // the gallery's kept toasts answer at once: a faded one would stay there, unseen
  const dismiss = () => (timed ? setLeaving(true) : onDismiss(toast.id));
  // biome-ignore lint/correctness/useExhaustiveDependencies: a newer skipped card starts the time again.
  useEffect(() => {
    if (!timed || toast.tone === "error") return undefined;
    const timer = setTimeout(
      () => setLeaving(true),
      LIFETIME[toast.skipped ? "skipped" : toast.action ? "action" : "plain"],
    );
    return () => clearTimeout(timer);
  }, [timed, toast.id, toast.tone, toast.action, toast.skipped]);

  return (
    <li
      className={styles.toast}
      data-tone={toast.tone ?? "neutral"}
      data-leaving={old ? "down" : leaving || undefined}
      data-skipped={toast.skipped || toast.quiet || undefined}
      inert={leaving}
      onAnimationEnd={(event) => {
        if (leaving && event.target === event.currentTarget) onDismiss(toast.id);
      }}
    >
      {toast.tone !== "told" && (
        <span className={styles.icon}>
          {toast.tone === "error" ? <IconAlert size={18} /> : <IconCheck size={18} />}
        </span>
      )}
      <span className={styles.text}>{toast.text}</span>
      {toast.action && (
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            toast.action?.onSelect();
            dismiss();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <IconButton
        label="Dismiss"
        size="sm"
        icon={<IconClose />}
        className={styles.close}
        onClick={dismiss}
      />
    </li>
  );
}

/** Polite status messages pinned to the bottom of the app frame (sticky, not fixed, so
 *  they stay inside the page's own width). Inline errors next to the field remain the primary channel.
 *  One is seen at a time: the next comes from above and sends the one before down and away; an
 *  error stays until it is dismissed.
 *  An open modal dialog makes the page under it inert, so then they stand in that dialog.
 *  `preview` lays its toasts out in place and keeps them, silently (the gallery). */
export default function ToastRegion({ toasts, onDismiss, preview = false }: ToastRegionProps) {
  const [host, setHost] = useState<Element | null>(null);
  const hasToasts = toasts.length > 0;
  // Only portal into an open modal dialog when there are toasts to show, so opening or closing a
  // dialog never triggers a post-paint portal mount/unmount inside the dialog.
  useEffect(() => {
    if (preview) return;
    if (!hasToasts) {
      setHost(null);
      return;
    }
    const sync = () => setHost([...document.querySelectorAll("dialog:modal")].at(-1) ?? null);
    sync();
    window.addEventListener("recall-modal-change", sync);
    return () => window.removeEventListener("recall-modal-change", sync);
  }, [preview, hasToasts]);
  const newest = toasts.findLast((toast) => toast.tone !== "error");
  const region = (
    <div
      className={styles.region}
      data-toasts=""
      data-act={
        newest?.skipped || newest?.quiet
          ? "skipped"
          : toasts.some((toast) => toast.action) || undefined
      }
      data-preview={preview || undefined}
      role={preview ? undefined : "status"}
      aria-live={preview ? undefined : "polite"}
    >
      <ol className={styles.list}>
        {toasts.map((toast) => (
          <Toast
            key={toast.skipped && !preview ? "skipped" : toast.id}
            toast={toast}
            onDismiss={onDismiss}
            timed={!preview}
            old={!preview && toast !== newest && toast.tone !== "error"}
          />
        ))}
      </ol>
    </div>
  );
  return host?.isConnected ? createPortal(region, host) : region;
}

/** The page's own notes. It alone listens to them, so a note never draws the page anew.
 *  `onCard`: a card fills the page; on a phone what worked is said above its words. */
export function PageToasts({ toasts, onCard = false }: { toasts: Toasts; onCard?: boolean }) {
  const all = useSyncExternalStore(toasts.subscribe, toasts.now);
  const strip = useTabs() && onCard;
  const shown = strip
    ? all.map((toast) => (toast.tone === "done" ? { ...toast, quiet: true } : toast))
    : all;
  useEffect(() => {
    const onPage = (event: HashChangeEvent) => {
      if (!samePage(event.oldURL, event.newURL)) toasts.leave();
    };
    window.addEventListener("hashchange", onPage);
    window.addEventListener("recall-modal-change", toasts.leave);
    return () => {
      window.removeEventListener("hashchange", onPage);
      window.removeEventListener("recall-modal-change", toasts.leave);
    };
  }, [toasts]);
  return <ToastRegion toasts={shown} onDismiss={toasts.dismiss} />;
}
