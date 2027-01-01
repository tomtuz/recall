import { href } from "../route.ts";
import { IconArrowRight, IconCopy, IconEdit, IconMore, IconPlus, IconTrash } from "./Icons.tsx";
import Menu from "./Menu.tsx";

type CardMenuCard = { id: number | string };
type CardMenuTopic = { id: number | string; courseId?: number | string; title: string };
type CardMenuActions<
  C extends CardMenuCard = CardMenuCard,
  T extends CardMenuTopic = CardMenuTopic,
> = {
  onCopyCard?: (card: C) => unknown;
  onDuplicate?: (card: C) => unknown;
  onMove?: (card: C, topic: T) => unknown;
  onDelete?: (card: C) => unknown;
};
type CardMenuProps<
  C extends CardMenuCard = CardMenuCard,
  T extends CardMenuTopic = CardMenuTopic,
> = {
  card: C;
  topic: T;
  text: string;
  topics?: T[];
  actions: CardMenuActions<C, T>;
  triggerClassName?: string;
};

/** The menu of one own card in an opened deck, the same in every theme: edit, copy, duplicate,
 *  move to another topic, delete. `topics`: every topic of the course.
 *  `actions`: { onCopyCard(card), onDuplicate(card), onMove(card, topic), onDelete(card) }. */
export default function CardMenu<C extends CardMenuCard, T extends CardMenuTopic>({
  card,
  topic,
  text,
  topics = [],
  actions,
  triggerClassName = undefined,
}: CardMenuProps<C, T>) {
  const others = topics.filter((t) => t.id !== topic.id);
  return (
    <Menu
      label={`Card actions: ${text}`}
      trigger={<IconMore />}
      triggerClassName={triggerClassName}
      items={[
        {
          label: "Edit",
          icon: <IconEdit />,
          href: href("add", { course: topic.courseId, topic: topic.id, card: card.id }),
        },
        { label: "Copy", icon: <IconCopy />, onSelect: () => actions.onCopyCard?.(card) },
        { label: "Duplicate", icon: <IconPlus />, onSelect: () => actions.onDuplicate?.(card) },
        ...(others.length ? [{ separator: true }] : []),
        ...others.map((t) => ({
          label: `Move to ${t.title}`,
          icon: <IconArrowRight />,
          onSelect: () => actions.onMove?.(card, t),
        })),
        { separator: true },
        {
          label: "Delete",
          icon: <IconTrash />,
          tone: "danger",
          onSelect: () => actions.onDelete?.(card),
        },
      ]}
    />
  );
}
