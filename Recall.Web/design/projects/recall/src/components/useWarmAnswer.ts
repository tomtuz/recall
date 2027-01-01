import { useEffect } from "react";
import { MovingPicture, warmRich } from "../lazyCards.ts";
import { resolveMedia } from "../media.ts";
import { sceneFor } from "../moving.ts";

const KEPT = 24; // the next cards' pictures, not every one of a long session
// url -> the loaded picture; held so the browser keeps it ready to draw
const warm = new Map<string, HTMLImageElement>();

/** Loads what a hidden answer needs (its pictures and the rich text renderer) while the
 *  question is read, so revealing draws the whole answer at once at its final height. */
export default function useWarmAnswer(text = "") {
  useEffect(() => {
    warmRich(text);
    for (const src of text.match(/media\/[\w.-]+/g) ?? []) {
      const scene = sceneFor(src);
      if (scene) Promise.all([MovingPicture.preload(), scene()]).catch(() => {});
      const url = resolveMedia(src);
      if (!url || warm.has(url)) continue;
      const picture = new Image();
      picture.src = url;
      warm.set(url, picture);
      if (warm.size > KEPT) warm.delete(warm.keys().next().value ?? "");
      picture.decode().catch(() => warm.delete(url));
    }
  }, [text]);
}
