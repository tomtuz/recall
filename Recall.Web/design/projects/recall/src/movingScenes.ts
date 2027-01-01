// The scenes behind moving pictures (content/moving). In the real app a card names its still by the
// name the server gave it, media/<hash>.webp: movingNames.json says which scene that is.

import type { LoadScene, Scene } from "./moving.ts";
import names from "./movingNames.json" with { type: "json" };

/** The switch: `true` puts the scenes into a build. The app also needs the folder content/moving. */
const IN_APP: boolean = true;

type SceneFile = { default: Scene };
type PlayerFile = { play: Awaited<ReturnType<LoadScene>>["play"] };
const on = IN_APP || import.meta.env?.DEV === true;
const scenes = on
  ? import.meta.glob<SceneFile>([
      "../content/moving/scenes/*.js",
      "!../content/moving/scenes/{index,body,body.data,planets}.js",
    ])
  : {};
const player = on ? import.meta.glob<PlayerFile>("../content/moving/kit/play.js") : {};
const named: Record<string, string> = on ? names : {};

/** Loads a scene and what plays it, only when a card asks; null where the build has none. */
export function loadScene(name: string | undefined): LoadScene | null {
  const load = scenes[`../content/moving/scenes/${name}.js`];
  const playing = player["../content/moving/kit/play.js"];
  if (!load || !playing) return null;
  return async () => {
    const [scene, { play }] = await Promise.all([load(), playing()]);
    return { scene: scene.default, play };
  };
}

export const shippedScene = (src: string): LoadScene | null =>
  loadScene(named[src.replace(/^media\/|\.webp$/g, "")]);
