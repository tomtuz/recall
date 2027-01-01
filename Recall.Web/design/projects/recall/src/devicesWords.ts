// What the learner's other devices change about today's cards, as one short sentence.
import type { TodayFacts } from "./liveFacts.ts";

/** `here`: what this device lists, `there`: what the server counts. Two sentences would break on a
 *  phone, so the larger fact is said. */
export function devicesWords(here: TodayFacts, there: TodayFacts): string {
  const lessNew = Math.max(0, here.fresh - there.fresh);
  const studied = lessNew + Math.max(0, here.review - there.review);
  // a new card studied elsewhere can come back as a review: that is not one more
  const more =
    Math.max(0, there.fresh - here.fresh) + Math.max(0, there.review - here.review - lessNew);
  if (!studied && !more) return "The same on all your devices.";
  if (studied >= more) return `You studied ${studied} of these on another device.`;
  // also cards that came due meanwhile, so not "from another device"
  return `${more} more came in since this page opened.`;
}
