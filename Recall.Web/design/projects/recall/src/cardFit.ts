// How large a picture may be, so that a studied card shows its whole answer. Only sums, all in px:
// useCardFit.ts reads the sizes and writes the result on the card.

export const LEAST = 144; // 9rem: the least a picture should have
export const SMALLEST = 88; // 5.5rem: what it may shrink to where that shows the whole answer
const GAP = 24;
const LEAST_WORDS = 240; // a column of words narrower than this is a list of words
const BESIDE = 0.48; // the picture's share of the width when it stands beside the words

export type CardFitSizes = {
  /** the height the page leaves the card's text */
  room: number;
  /** the height a picture may fill by itself: the size the owner gave the card, else the room */
  aim?: number;
  /** the width of the text */
  wide: number;
  /** the height of everything but the pictures; what belongs to a picture (its slider) counts here */
  words: number;
  /** the part of `words` over and under the text the picture stands in: the question, the labels */
  around: number;
  picture: {
    /** rows of pictures under each other */
    rows: number;
    /** its height as the style draws it, and the most it can have: the width's or the file's own */
    usual: number;
    most: number;
    /** width : height */
    ratio: number;
    /** the slider under it */
    foot?: number;
    /** it can leave the text's column: one picture, with words beside it */
    alone: boolean;
  };
};
export type CardFit = {
  place: "under" | "beside";
  high: number;
  /** the picture's column, when it stands beside the words */
  wide?: number;
  /** nothing helped: the card scrolls */
  scrolls: boolean;
};

/** 1 the card may take the whole room, 2 the picture gets what the words leave, 3 it goes beside
 *  them where that is too little and it is larger there, 4 the card scrolls. */
export default function cardFit({
  room,
  aim = room,
  wide,
  words,
  around,
  picture,
}: CardFitSizes): CardFit {
  const { rows, usual, most, ratio, foot = 0, alone } = picture;
  const least = Math.min(LEAST, usual, most);
  const left = (height: number) => Math.floor((height - words) / rows);
  const high = Math.min(most, Math.max(left(Math.min(aim, room)), Math.min(usual, left(room))));
  if (high >= least) return { place: "under", high, scrolls: false };
  if (alone) {
    const column = Math.min(wide * BESIDE, wide - GAP - LEAST_WORDS);
    const tall = Math.floor(Math.min(most, column / ratio, room - around - foot));
    if (tall >= Math.min(least, SMALLEST) && tall > high)
      return { place: "beside", high: tall, wide: Math.floor(tall * ratio), scrolls: false };
  }
  if (high >= Math.min(least, SMALLEST)) return { place: "under", high, scrolls: false };
  return { place: "under", high: least, scrolls: true };
}
