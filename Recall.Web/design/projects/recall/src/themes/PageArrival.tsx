import type { ReactNode } from "react";
import { type AppHealth, arrivalOf } from "../appHealth.ts";
import EmptyState from "../components/EmptyState.tsx";
import Opening from "../components/Opening.tsx";
import PageTrouble, { type Trouble, troubleOf } from "../components/PageTrouble.tsx";
import { NOT_FOUND } from "../pageViews.ts";
import { WALL_PAGES } from "../wallPages.ts";
import type { BarFn, RecallApp, ThemePages } from "./PageScreen.tsx";
import styles from "./ThemesPage.module.css";

type PageArrivalProps = {
  app: RecallApp & AppHealth;
  view: string;
  /** dark or light: the ground while it arrives */
  scheme: string;
  bar: BarFn;
  pages: ThemePages;
  children: ReactNode;
};

/** The page once its data is here; until then the opening's mark over an empty page, so it comes
 *  whole, or why it cannot be shown. */
export default function PageArrival({ app, view, scheme, bar, pages, children }: PageArrivalProps) {
  const arrival = arrivalOf(app);
  const trouble: Trouble | null =
    arrival === "failed"
      ? troubleOf(app.loadError)
      : view === NOT_FOUND && arrival === "here"
        ? "missing"
        : null;
  if (trouble) {
    const { Surface } = pages;
    return (
      <Surface narrow bar={bar()}>
        <PageTrouble
          kind={trouble}
          onRetry={app.reload}
          Empty={pages.EmptyState ?? EmptyState}
          emptyProps={pages.emptyProps}
        />
      </Surface>
    );
  }
  if (arrival === "here") return children;
  return (
    <>
      <div data-swipe-window="fixed">
        <main className={WALL_PAGES.includes(view) ? styles.whole : undefined} />
      </div>
      <Opening scheme={scheme} />
    </>
  );
}
