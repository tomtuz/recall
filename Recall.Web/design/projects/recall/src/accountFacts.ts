import { FACT_WORDS, type FactsApp, factsOf, useFact } from "./liveFacts.ts";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** Since when the account exists and how many courses it has now, asked as its page opens.
 *  `since` is null where nobody can tell; `courses` is this device's count until the answer. */
export function useAccountFacts(app: FactsApp, courses: number) {
  const load = factsOf(app).account;
  const fact = useFact(load, `${app.viewer?.id}:${courses}`);
  return {
    since: !load
      ? null
      : fact.state === "ready"
        ? day.format(new Date(fact.value.createdAt))
        : FACT_WORDS[fact.state],
    courses: fact.value?.courseCount ?? courses,
  };
}
