// Additional font pairs (fonts.module.css) load on demand so the default pair stays in the
// initial stylesheet.
import { useEffect, useState } from "react";
import { FONTS, isFonts } from "./fonts.ts";
import { insist } from "./onDemand.ts";

const PATIENCE_MS = 300;

let loaded = "";
let pending: Promise<string> | null = null;

/** Fetches the rules of the other pairs, not the fonts themselves. */
export function loadFontPairs(): Promise<string> {
  pending ??= insist(() => import("./fonts.module.css")).then(
    (module) => {
      loaded = module.default.fonts;
      return loaded;
    },
    (error) => {
      pending = null;
      throw error;
    },
  );
  return pending;
}

export const isOtherPair = (fonts: unknown): fonts is string =>
  isFonts(fonts) && fonts !== FONTS[0].value;

/** Preloads the stylesheet and faces for a non-default font pair, waiting at most 300 ms. */
export async function openFontPair(fonts: string) {
  const probe = document.createElement("i");
  probe.className = await loadFontPairs();
  Object.assign(probe.dataset, { palette: "", fonts });
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const families = ["--rc-serif", "--rc-sans"].map((role) => style.getPropertyValue(role));
  probe.remove();
  await Promise.race([
    Promise.allSettled(families.map((family) => document.fonts.load(`500 1em ${family}`))),
    new Promise((resolve) => {
      setTimeout(resolve, PATIENCE_MS);
    }),
  ]);
}

/** The class that lets `data-fonts` choose another pair; empty for the usual one. */
export default function useFontPair(fonts?: string): string {
  const other = isOtherPair(fonts);
  const [name, setName] = useState(loaded);
  useEffect(() => {
    if (!other || name) return undefined;
    let here = true;
    loadFontPairs().then(
      (ready) => here && setName(ready),
      () => {},
    );
    return () => {
      here = false;
    };
  }, [other, name]);
  return other ? name || loaded : "";
}
