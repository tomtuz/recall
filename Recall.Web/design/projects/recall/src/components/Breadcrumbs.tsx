import styles from "./Breadcrumbs.module.css";
import { IconChevronLeft, IconChevronRight } from "./Icons.tsx";

type BreadcrumbItem = { href?: string; label: React.ReactNode };
type BreadcrumbsProps = { items: BreadcrumbItem[] };

/** Path to the current page. The last item is the current page and is not a link. Each
 *  separator leads its item, so a trail that wraps never ends a line on a bare "›". On a phone
 *  only the parent shows, as a back link ("‹ Course"): the page's h1 already names this page. */
export default function Breadcrumbs({ items }: BreadcrumbsProps) {
  const parent = items.length - 2;
  return (
    <nav aria-label="Breadcrumb" className={styles.crumbs}>
      <ol className={styles.list}>
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li
              key={item.href ?? `page:${item.label}`}
              className={styles.item}
              data-parent={i === parent || undefined}
            >
              {i > 0 && <IconChevronRight size={14} className={styles.sep} />}
              {last ? (
                <span aria-current="page" className={styles.current}>
                  {item.label}
                </span>
              ) : (
                <a href={item.href} className={styles.link}>
                  {i === parent && <IconChevronLeft size={16} className={styles.back} />}
                  {i === parent && <span className={styles.backHint}>Back to </span>}
                  <span className={styles.label}>{item.label}</span>
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
