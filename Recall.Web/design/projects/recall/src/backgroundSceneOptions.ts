export type BackdropOption = {
  value: string;
  label: string;
  asset: string;
  group?: string;
};

export const BASE_BACKDROPS: BackdropOption[] = [
  { value: "exchange", label: "The exchange", asset: "background-dialogue" },
  { value: "garden", label: "Memory garden", asset: "background-memory-garden" },
];

// Additional painted backdrop options.
export const ADDITIONAL_BACKDROPS: BackdropOption[] = [
  {
    value: "golden-pear",
    label: "The golden pear",
    asset: "background-golden-pear",
    group: "Symbols",
  },
  {
    value: "golden-apple",
    label: "An idea within reach",
    asset: "background-golden-apple",
    group: "Symbols",
  },
  {
    value: "golden-cup",
    label: "A pause after study",
    asset: "background-golden-cup",
    group: "Symbols",
  },
  {
    value: "agora-debate",
    label: "The question in the agora",
    asset: "background-agora-debate",
    group: "Dialogue",
  },
  {
    value: "stoa-walk",
    label: "A walking lesson",
    asset: "background-stoa-walk",
    group: "Dialogue",
  },
  {
    value: "geometry",
    label: "Geometry in the sand",
    asset: "background-geometry",
    group: "Study",
  },
  {
    value: "astronomy",
    label: "The evening sky",
    asset: "background-astronomy",
    group: "Study",
  },
  {
    value: "lamp-library",
    label: "The lamp-lit library",
    asset: "background-lamp-library",
    group: "Study",
  },
  {
    value: "botany",
    label: "The olive study",
    asset: "background-botany",
    group: "Study",
  },
  {
    value: "lyre-lesson",
    label: "A lesson in harmony",
    asset: "background-lyre-lesson",
    group: "Study",
  },
  {
    value: "memory-fountain",
    label: "Remembering by the fountain",
    asset: "background-memory-fountain",
    group: "Study",
  },
  {
    value: "mapmakers",
    label: "The mapmakers",
    asset: "background-mapmakers",
    group: "Study",
  },
  {
    value: "acropolis",
    label: "Athens at first light",
    asset: "background-acropolis",
    group: "Places",
  },
  {
    value: "delphi",
    label: "The terraces of Delphi",
    asset: "background-delphi",
    group: "Places",
  },
  {
    value: "amphitheatre",
    label: "The quiet theatre",
    asset: "background-amphitheatre",
    group: "Places",
  },
  {
    value: "coastal-portico",
    label: "Room for a thought",
    asset: "background-coastal-portico",
    group: "Places",
  },
  {
    value: "alexandria",
    label: "The harbor of ideas",
    asset: "background-alexandria",
    group: "Places",
  },
  {
    value: "sculpture-lesson",
    label: "Learning to see",
    asset: "background-sculpture-lesson",
    group: "Study",
  },
  {
    value: "aristotle",
    label: "Aristotle · the close observer",
    asset: "background-aristotle",
    group: "Classical minds",
  },
  {
    value: "plato",
    label: "Plato · a larger question",
    asset: "background-plato",
    group: "Classical minds",
  },
  {
    value: "socrates",
    label: "Socrates · in conversation",
    asset: "background-socrates",
    group: "Classical minds",
  },
  {
    value: "archimedes",
    label: "Archimedes · the shape of a problem",
    asset: "background-archimedes",
    group: "Classical minds",
  },
  {
    value: "euclid",
    label: "Euclid · a clear construction",
    asset: "background-euclid",
    group: "Classical minds",
  },
  {
    value: "hypatia",
    label: "Hypatia · a sky of questions",
    asset: "background-hypatia",
    group: "Classical minds",
  },
  {
    value: "einstein",
    label: "Einstein · a quiet thought",
    asset: "background-einstein",
    group: "Modern minds",
  },
  {
    value: "curie",
    label: "Marie Curie · patient observation",
    asset: "background-curie",
    group: "Modern minds",
  },
  {
    value: "newton",
    label: "Newton · light and attention",
    asset: "background-newton",
    group: "Modern minds",
  },
  {
    value: "lovelace",
    label: "Ada Lovelace · patterns in motion",
    asset: "background-lovelace",
    group: "Modern minds",
  },
  {
    value: "darwin",
    label: "Darwin · looking closely",
    asset: "background-darwin",
    group: "Modern minds",
  },
  {
    value: "turing",
    label: "Alan Turing · a patient pattern",
    asset: "background-turing",
    group: "Modern minds",
  },
];
