// Which cards a topic has and which topics a course has, sorted out once per list. The store
// never changes a list in place (an edit makes a new one), so the list itself is the key and a
// list nobody holds any more takes its index with it.
import type { Card, Topic } from "./cardProtocol.ts";

function indexed<T extends object>(keyOf: (item: T) => unknown) {
  const known = new WeakMap<T[], Map<unknown, T[]>>();
  return (items: T[], key: unknown): readonly T[] => {
    let groups = known.get(items);
    if (!groups) {
      groups = new Map();
      for (const item of items) {
        const id = keyOf(item);
        const group = groups.get(id);
        if (group) group.push(item);
        else groups.set(id, [item]);
      }
      known.set(items, groups);
    }
    return groups.get(key) ?? [];
  };
}

/** Read only: every caller gets the same list. */
export const cardsByTopic = indexed((card: Card) => card.topicId);
export const topicsByCourse = indexed((topic: Topic) => topic.courseId);
