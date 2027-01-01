import type { Viewer } from "./cardProtocol.ts";
import type { Author } from "./components/AuthorLine.tsx";
import { isAdmin, isOwner, type StoreCourse, type StoreState, userById } from "./store.ts";

/** Who a course is by; one that belongs to nobody comes with Recall itself. */
export const ownerName = (state: StoreState, course: StoreCourse) =>
  userById(state, course.ownerId)?.name ?? "Recall";

/** Whose course it is, for its small facts (AuthorLine); nothing on one's own. */
export const authorOf = (
  state: StoreState,
  viewer: Viewer | null,
  course: StoreCourse,
): Author | undefined =>
  isOwner(viewer, course)
    ? undefined
    : { name: ownerName(state, course), admin: isAdmin(userById(state, course.ownerId)) };

/** The owner's name on a course that is not the viewer's: an administrator looks after those too. */
export const strangerName = (
  { state, viewer }: { state: StoreState; viewer: Viewer | null },
  course: StoreCourse,
) => (isOwner(viewer, course) ? undefined : ownerName(state, course));
