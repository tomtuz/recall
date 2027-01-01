import type { CSSProperties } from "react";
import { ADDITIONAL_BACKDROPS, BASE_BACKDROPS } from "../backgroundSceneOptions.ts";
import styles from "./RecallBackdrop.module.css";

// Responsive WebP backdrop copies: full width for desktop layouts and 800 px for phones.
const images = import.meta.glob<string>("../assets/backdrops/derived/*.webp", {
  eager: true,
  import: "default",
});
const copies = (name: string) => ({
  wide: images[`../assets/backdrops/derived/${name}-1536.webp`],
  narrow: images[`../assets/backdrops/derived/${name}-800.webp`],
});

type BackdropEntry = {
  value: string;
  label: string;
  wide?: string;
  narrow?: string;
};

export const BACKDROPS: BackdropEntry[] = [
  { value: "none", label: "None" },
  ...BASE_BACKDROPS.map(({ value, label, asset }) => ({ value, label, ...copies(asset) })),
  ...ADDITIONAL_BACKDROPS.map(({ value, label, asset }) => ({ value, label, ...copies(asset) })),
];
export const backdropScene = (value: unknown) =>
  BACKDROPS.some((scene) => scene.value === value) ? (value as string) : "none";
export const backdropStrength = (value: unknown) => {
  if (value == null || value === "") return 16;
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(24, number)) : 16;
};

/** Decorative scene behind the reading surfaces, drawn as the layer's background (see the
 *  CSS): a wide copy for desktop layouts, a narrow one for phones; the browser fetches only the
 *  one the layout uses. The original painting remains unmodified. */
export default function RecallBackdrop({
  scene = "none",
  strength = 16,
}: {
  scene?: string;
  strength?: number | string;
}) {
  const item = BACKDROPS.find((entry) => entry.value === backdropScene(scene));
  if (!item?.wide) return null;
  const visible = backdropStrength(strength) > 0;
  const style = {
    "--rc-backdrop-strength": backdropStrength(strength) / 100,
    "--rc-backdrop-wide": visible ? `url("${item.wide}")` : "none",
    "--rc-backdrop-narrow": visible ? `url("${item.narrow}")` : "none",
  } as CSSProperties;
  return (
    <div className={styles.layer} data-recall-backdrop={scene} aria-hidden="true" style={style} />
  );
}
