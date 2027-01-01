// Facts a page asks for only when the learner looks at them (the design's liveFacts.ts says where each
// one stands), and the sending of ratings kept on this device, which one of them needs first.
import * as Api from "./api.ts";
import type { LiveFacts } from "./liveFacts.ts";
import * as Offline from "./offline.ts";
import { hasEnded } from "./sessionEnded.ts";

const isCurrent = (owner: number | undefined) => owner === Api.getCurrentUser()?.id && !hasEnded();
const changed = () => new Api.ApiError(401, "Session changed.");

/** Sends what `owner` rated while the server was away; how many were sent. */
export const sendKept = (owner: number | undefined) =>
  Offline.flushReviews(owner, (id, rating, operationId) => {
    if (!isCurrent(owner)) throw changed();
    return Api.api.reviewCard(id, rating, operationId);
  });

/** For one account: once another one is signed in, every question and late answer is refused. */
export function serverFacts(owner: number): Required<LiveFacts> {
  async function ask<T>(read: () => Promise<T>): Promise<T> {
    if (!isCurrent(owner)) throw changed();
    const answer = await read();
    if (!isCurrent(owner)) throw changed();
    return answer;
  }
  return {
    async card(id) {
      const { dueAt, lastReviewedAt, lapses } = await ask(() => Api.api.getCard(id));
      return { dueAt, lastReviewedAt, lapses: lapses ?? 0 };
    },
    async account() {
      const { createdAt, courseCount } = await ask(Api.api.profile);
      return { createdAt, courseCount };
    },
    async today() {
      await sendKept(owner);
      if (Offline.keptReviews(owner).length)
        throw new Error("Ratings on this device are not sent yet.");
      const { dueToday, newCount } = await ask(Api.api.dashboard);
      return { review: dueToday, fresh: newCount };
    },
  };
}
