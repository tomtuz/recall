import file from "./recall.json" with { type: "json" };

/** Read the same document in both Vite servers and in the built app. */
export const projectFile = file;
export function definition(design = "") {
  return Object.hasOwn(file.themes, design)
    ? file.themes[design as keyof typeof file.themes]
    : undefined;
}

// The server reply can arrive well before Vite's reload. Keep references held by the renderers.
export function updateProjectThemes(next: { themes: Record<string, object> }) {
  if (!import.meta.env?.DEV || !next?.themes?.day || !next.themes.night) return;
  for (const id of ["night", "day"] as const) {
    Object.assign(file.themes[id], next.themes[id]);
  }
  window.dispatchEvent(new Event("recall-project-themes"));
}

if (import.meta.hot) {
  import.meta.hot.accept("./recall.json", (updated) => updateProjectThemes(updated?.default));
}
