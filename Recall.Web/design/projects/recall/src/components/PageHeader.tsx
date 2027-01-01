import type { ReactNode, Ref } from "react";
import styles from "./PageHeader.module.css";

type PageHeaderProps = {
  title: ReactNode;
  lead?: ReactNode;
  crumbs?: ReactNode;
  facts?: ReactNode;
  actions?: ReactNode;
  mark?: ReactNode;
  stacked?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
};

/** The top of every screen: optional crumbs, the page's single h1, a short lead,
 *  facts (chips) and actions. Actions wrap under the title on narrow frames; on a phone the
 *  mark sits beside the h1 only and the rest runs full width below.
 *  `stacked` keeps the actions under the text at every width (beside a book, say).
 *  `lead` stays plain text at reading width; `mark` is an optional decoration. */
export default function PageHeader({
  title,
  lead,
  crumbs = null,
  facts = null,
  actions = null,
  mark = null,
  stacked = false,
  headingRef = undefined,
}: PageHeaderProps) {
  return (
    <header className={styles.header}>
      {crumbs}
      <div className={styles.row} data-stacked={stacked || undefined}>
        {mark && <span className={styles.mark}>{mark}</span>}
        <div className={styles.text}>
          <h1 className={styles.title} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
            {title}
          </h1>
          {lead && <p className={styles.lead}>{lead}</p>}
          {facts && <div className={styles.facts}>{facts}</div>}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </header>
  );
}
