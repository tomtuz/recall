// Pictures that can move. A card names a plain picture file, and that still stands wherever nothing
// moves (the editor, an export, a browser that cannot draw it); a scene registered under the same
// name plays over it. Scenes live in content/moving.
import { shippedScene } from "./movingScenes.ts";

export type Scene = {
  id: string;
  alt: string;
  still: number;
  control: {
    label: string;
    min: number;
    max: number;
    step: number;
    show: (value: number) => string | number;
    auto: (share: number) => number;
  };
};
/** What plays a scene in a box; the scene decides nothing about the page, the page nothing about the drawing. */
export type Player = {
  ready: Promise<unknown>;
  readonly paused: boolean;
  again: () => void;
  toggle: () => void;
  set: (value: number) => void;
  stop: () => void;
};
type Play = (box: HTMLElement, scene: Scene, says: { onValue: (value: number) => void }) => Player;
export type LoadScene = () => Promise<{ scene: Scene; play: Play }>;

const scenes = new Map<string, LoadScene | null>();
export const registerScene = (src: string, load: LoadScene) => scenes.set(src, load);
/** Always the same function for a picture: a new one would build the scene again at each redraw. */
export function sceneFor(src: string): LoadScene | null {
  if (!scenes.has(src)) scenes.set(src, shippedScene(src));
  return scenes.get(src) ?? null;
}
