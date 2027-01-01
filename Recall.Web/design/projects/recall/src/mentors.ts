// Mentor portraits: transparent painted head-and-shoulders loaded as responsive WebP assets,
// each paired with its medallion color (MentorCompanion).
import { isKept } from "./removed.ts";

const images = import.meta.glob<string>("./assets/mentors/derived/*.webp", {
  eager: true,
  import: "default",
});

const NAMES = [
  ["einstein", "Albert Einstein", "#2f5f6b"],
  ["newton", "Isaac Newton", "#7a2f2a"],
  ["euler", "Leonhard Euler", "#5d7450"],
  ["von-neumann", "John von Neumann", "#b98a3e"],
  ["curie", "Marie Curie", "#c08b45"],
  ["lovelace", "Ada Lovelace", "#9a5a4a"],
  ["aristotle", "Aristotle", "#35577a"],
  ["socrates", "Socrates", "#8c4630"],
].filter(([id]) => isKept("mentor", id));

export const MENTORS = NAMES.map(([id, name, ground]) => ({
  value: id,
  label: name,
  ground,
  src: images[`./assets/mentors/derived/mentor-${id}-336.webp`],
  srcSet: [160, 256, 336]
    .map((width) => `${images[`./assets/mentors/derived/mentor-${id}-${width}.webp`]} ${width}w`)
    .join(", "),
}));

export const MENTOR_OPTIONS = [
  { value: "own", label: "Each theme's own" },
  { value: "none", label: "None" },
  ...MENTORS.map(({ value, label }) => ({ value, label })),
];

// whose clothes go with a theme's colours
const OF_THEME: Record<string, string> = {
  books: "einstein",
  night: "newton",
  day: "aristotle",
  wine: "euler",
  charcoal: "von-neumann",
  olive: "lovelace",
};

export const mentorById = (id: string | undefined) =>
  MENTORS.find((mentor) => mentor.value === id) ?? null;

/** The mentor a theme shows for a choice of MENTOR_OPTIONS; null for none. One that is no longer there
 *  leaves the place to the theme's own. */
export const mentorFor = (choice: string, theme: string) =>
  choice === "none" ? null : (mentorById(choice) ?? mentorById(OF_THEME[theme]));
