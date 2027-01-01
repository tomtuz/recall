/** A count with its word: "1 card", "2 cards". */
export const howMany = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;
