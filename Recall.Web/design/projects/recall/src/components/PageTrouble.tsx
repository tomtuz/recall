import { useState } from "react";
import { href } from "../route.ts";
import type { ThemePages } from "../themes/PageScreen.tsx";
import Button from "./Button.tsx";
import EmptyState from "./EmptyState.tsx";

export type Trouble = "server" | "away" | "missing" | "broken";

type PageTroubleProps = {
  kind: Trouble;
  /** asks for the data again */
  onRetry?: () => void | Promise<void>;
  /** the theme's own empty page (themes/own.ts) */
  Empty?: typeof EmptyState | NonNullable<ThemePages["EmptyState"]>;
  emptyProps?: object;
  /** opens the report about a page that broke */
  onReport?: () => void;
};

const WORDS: Record<Trouble, { title: string; text: string }> = {
  server: {
    title: "Recall could not load your courses",
    text: "The server had a problem. Try again in a moment.",
  },
  away: {
    title: "Recall could not load your courses",
    text: "There is no connection to the server. Check your internet.",
  },
  missing: {
    title: "This page does not exist",
    text: "The address may be old or mistyped.",
  },
  broken: {
    title: "Something went wrong on this page",
    text: "Reload it, or go back to the start page.",
  },
};

/** Why the data did not come, as the app tells it: only a lost connection says "connection". */
export const troubleOf = (loadError = ""): Trouble =>
  !navigator.onLine || /connection/i.test(loadError) ? "away" : "server";

const reloadPage = () => window.location.reload();
/** A page that broke is not trusted to change to another one: the start page is loaded anew. */
const startAnew = () => {
  window.location.hash = href("today").slice(1);
  reloadPage();
};

/** A whole page in place of one that cannot be shown: what happened in a sentence, and the way on. */
export default function PageTrouble({
  kind,
  onRetry,
  Empty = EmptyState,
  emptyProps,
  onReport,
}: PageTroubleProps) {
  const [busy, setBusy] = useState(false);
  const { title, text } = WORDS[kind];
  const again = async () => {
    setBusy(true);
    await onRetry?.();
    setBusy(false);
  };
  const actions =
    kind === "missing" ? (
      <Button variant="strong" href={href("today")}>
        Go to the start page
      </Button>
    ) : kind === "broken" ? (
      <>
        <Button variant="strong" onClick={reloadPage}>
          Reload the page
        </Button>
        <Button variant="quiet" onClick={startAnew}>
          Go to the start page
        </Button>
        {onReport && (
          <Button variant="ghost" aria-haspopup="dialog" onClick={onReport}>
            Send report
          </Button>
        )}
      </>
    ) : (
      <Button variant="strong" busy={busy} onClick={onRetry ? again : reloadPage}>
        Try again
      </Button>
    );
  return (
    <div role={kind === "missing" ? undefined : "alert"} data-trouble={kind}>
      <Empty {...emptyProps} level={1} title={title} actions={actions}>
        {text}
      </Empty>
    </div>
  );
}
