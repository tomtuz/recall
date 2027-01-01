import EmptyState from "./EmptyState.tsx";

type NoDecksProps = {
  /** the learner's own list, else the one with decks of others */
  mine?: boolean;
  search?: string;
};

/** What a list of decks says while it holds none; the page around it stays the same. */
export default function NoDecks({ mine = false, search = "" }: NoDecksProps) {
  if (search)
    return (
      <EmptyState
        compact
        title={search.startsWith("#") ? "No deck has this tag" : "No deck has this name"}
      >
        Try another word.
      </EmptyState>
    );
  return (
    <EmptyState compact title={mine ? "No courses yet" : "No public courses yet"}>
      {mine
        ? "Make one with New course, or copy one from Explore."
        : "Courses other learners share show up here."}
    </EmptyState>
  );
}
