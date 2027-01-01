import Button from "./Button.tsx";
import EmptyState from "./EmptyState.tsx";
import { IconRestart } from "./Icons.tsx";

type LookedThroughProps = { count: number; back: string; label: string; onAgain: () => void };

/** The end of a deck that was only looked through: nothing was rated, so there is nothing to sum up. */
export default function LookedThrough({ count, back, label, onAgain }: LookedThroughProps) {
  return (
    <EmptyState
      title="That was the whole deck"
      actions={
        <>
          <Button variant="strong" href={back}>
            {label}
          </Button>
          <Button variant="quiet" icon={<IconRestart />} onClick={onAgain}>
            Look again
          </Button>
        </>
      }
    >
      {count} {count === 1 ? "card" : "cards"}, none of them rated.
    </EmptyState>
  );
}
