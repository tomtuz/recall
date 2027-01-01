// The font pairs Recall can wear: a serif for titles, book covers and questions, a sans for the
// rest. The first is the default: its faces live in theme.module.css, and the others live in
// fonts.module.css (loaded on demand by useFontPair.ts).
export const FONTS = [
  { value: "caslon", label: "Libre Caslon + Hanken Grotesk" },
  { value: "fraunces", label: "Fraunces + Inter" },
  { value: "source", label: "Source Serif + Source Sans" },
  { value: "spectral", label: "Spectral + Hanken Grotesk" },
  { value: "newsreader", label: "Newsreader + Instrument Sans" },
  { value: "literata", label: "Literata + Figtree" },
  { value: "garamond", label: "EB Garamond + Hanken Grotesk" },
  { value: "playfair", label: "Playfair Display + DM Sans" },
  { value: "instrument", label: "Instrument Serif + Instrument Sans" },
];

export const isFonts = (value: unknown) => FONTS.some((pair) => pair.value === value);
