import { IconChevronRight, IconEdit, IconMore, IconTrash } from "./Icons.tsx";
import Menu from "./Menu.tsx";
import styles from "./TopicRow.module.css";

type TopicRowProps = {
  topic: { position?: number; title: string; summary?: string };
  cardCount: number;
  due?: number;
  href: string;
  onEdit?: () => void;
  onDelete?: () => void;
};

/** One topic in a course, as a line of its contents: number, title, summary and card counts. The whole row opens the
 *  topic; the manage menu is a separate control. */
export default function TopicRow({
  topic,
  cardCount,
  due = undefined,
  href,
  onEdit = undefined,
  onDelete = undefined,
}: TopicRowProps) {
  return (
    <li className={styles.row}>
      <span className={styles.number} aria-hidden="true">
        {topic.position}
      </span>
      <div className={styles.text}>
        <h3 className={styles.title}>
          <a className={styles.link} href={href}>
            {topic.title}
          </a>
        </h3>
        {topic.summary && <p className={styles.summary}>{topic.summary}</p>}
      </div>
      <div className={styles.meta}>
        {due != null && due > 0 && <span className={styles.due}>{due} due</span>}
        <span>
          {cardCount} {cardCount === 1 ? "card" : "cards"}
        </span>
        <span className={styles.end}>
          {onEdit ? (
            <Menu
              label={`Manage ${topic.title}`}
              trigger={<IconMore />}
              items={[
                {
                  label: "Rename topic",
                  icon: <IconEdit />,
                  haspopup: "dialog" as const,
                  onSelect: onEdit,
                },
                { label: "Delete topic", icon: <IconTrash />, onSelect: onDelete, tone: "danger" },
              ]}
            />
          ) : (
            <IconChevronRight className={styles.chevron} />
          )}
        </span>
      </div>
    </li>
  );
}
