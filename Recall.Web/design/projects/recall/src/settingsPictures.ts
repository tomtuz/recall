// Thumbnail previews of themes, study pages, card styles and backgrounds for the settings dialog.
import { MENTORS } from "./mentors.ts";
import { GROUNDS, type GroundPage, groundsOff, usualLabel } from "./themes/pageBackgrounds.ts";

// The window and the preloader must agree on which group opens next.
export const PLACES = {
  page: { tab: "theme", top: 0, tall: false },
  study: { tab: "card", top: 0, tall: false },
};

const images = import.meta.glob<string>("./assets/settings/*.webp", {
  eager: true,
  import: "default",
});

export const settingsPicture = (name: string): string | undefined =>
  images[`./assets/settings/${name}.webp`];

const held = new Map<string, Promise<unknown>>();

/** Loads and decodes a picture ahead, and keeps it so. One that fails is asked for again. */
function hold(src: string | undefined, srcSet?: string) {
  if (!src || held.has(src)) return src && held.get(src);
  const picture = new Image();
  if (srcSet) Object.assign(picture, { sizes: "5rem", srcset: srcSet });
  picture.src = src;
  const ready = picture.decode().then(
    () => picture,
    () => held.delete(src),
  );
  held.set(src, ready);
  return ready;
}

/** Decode the first visible choices on request. Other groups may never be opened. */
export function holdSettingsPictures(design: string, page?: GroundPage) {
  const { tab } = PLACES[page === "study" ? "study" : "page"];
  if (tab === "text") return Promise.resolve();
  if (tab === "mentor") return Promise.all(MENTORS.map(({ src, srcSet }) => hold(src, srcSet)));
  if (tab === "card")
    return Promise.all(
      Object.entries(images)
        .filter(([path]) => path.includes("/face-") || path.includes(`/look-${design}-`))
        .map(([, src]) => hold(src)),
    );
  const names = ["theme-night", "theme-day"];
  if (page && GROUNDS[design]) {
    const hidden = groundsOff(design);
    if (usualLabel(design, page)) names.push(`usual-${design}-${page}`);
    const shown = GROUNDS[design].paintings.filter((p) => !hidden.includes(p.value));
    for (const option of shown.slice(0, 2)) names.push(`ground-${option.value}`);
  }
  return Promise.all(names.map((name) => hold(settingsPicture(name))));
}
