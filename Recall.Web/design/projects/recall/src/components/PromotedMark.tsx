import Chip from "./Chip.tsx";
import { IconStar } from "./Icons.tsx";

export const PROMOTED = "Promoted";

/** On a course made by hand to show what cards can do (`course.promoted`). A copy of it has none.
 *  In a row of courses it is only a star: PromotedStar. */
export default function PromotedMark() {
  return (
    <Chip tone="honey" icon={<IconStar />}>
      {PROMOTED}
    </Chip>
  );
}
