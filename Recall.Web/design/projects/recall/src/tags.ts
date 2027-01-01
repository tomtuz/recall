// A card's tags are one comma-separated string, as the server keeps them.

export const splitTags = (value = "") =>
  value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

/** One list without repeats: "HTTP" and "http" are the same tag, the first spelling stays. */
export const uniqueTags = (tags: string[]) => {
  const seen = new Set<string>();
  return tags.filter((tag) => {
    const key = tag.toLocaleLowerCase();
    return !seen.has(key) && seen.add(key);
  });
};

export const joinTags = (tags: string[]) => tags.join(",");

/** Tags written by hand in card text: with a comma in the line a tag may hold spaces, else each word is one. */
export const readTags = (text: string) =>
  (text.includes(",") ? text.split(",") : text.split(/\s+/))
    .map((tag) => tag.trim().replace(/^#/, ""))
    .filter(Boolean);

/** The same tags as one line of card text, so that readTags gives them back. */
export const writeTags = (tags: string[]) =>
  tags.some((tag) => /\s/.test(tag))
    ? `${tags.join(", ")}${tags.length === 1 ? "," : ""}`
    : tags.join(" ");
