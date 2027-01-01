import useMedia from "./useMedia.ts";

/** Whether the pages are at the bottom (TabBar): a phone held upright. The bars' styles hide
 *  their own links by the same words. */
export default function useTabs() {
  return useMedia("(max-width: 40rem) and (min-height: 26rem)");
}
