// biome-ignore lint/suspicious/noExplicitAny: whichever properties the part had that stood here
type Parts = Record<string, any>;

/** Parts only the old themes wear by themselves: the shared one is drawn. */
export const OLD_PARTS: {
  windows?: Parts;
  ratings?: Parts;
  summaries?: Parts;
  editors?: Parts;
} = {};
