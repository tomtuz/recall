// Pre-rendered paper card images for the Day front page, with layout bounds in ready-cards.json.
import type { CSSProperties } from "react";
import facts from "./assets/themes/ready/ready-cards.json";

const { sunlit } = facts;
type Size = (typeof sunlit)["phone"];
const pictures = import.meta.glob<string>("./assets/themes/ready/*.avif", {
  eager: true,
  import: "default",
  query: "?url",
});

const drawn = (size: "phone" | "pc", scales: number[]) =>
  `image-set(${scales
    .map((scale) => {
      const url = pictures[`./assets/themes/ready/sunlit-${size}-${scale}x.avif`];
      return `url("${url}") type("image/avif") ${scale}x`;
    })
    .join(",")})`;

function measures(size: Size, at: string) {
  const [top, right, bottom, left] = size.out;
  const values = {
    wide: size.cw,
    above: size.above,
    below: size.below,
    top,
    right,
    bottom,
    left,
    lift: size.lift,
    gap: size.gap,
    title: size.ts,
    button: size.bw,
  };
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [`--${at}-${key}`, `${(value ?? 0) / 16}rem`]),
  );
}

export const cardStyle = {
  ...measures(sunlit.phone, "phone"),
  ...measures(sunlit.pc, "pc"),
  "--phone-card": drawn("phone", [2, 3]),
  "--pc-card": drawn("pc", [1, 2]),
} as CSSProperties;

/** The card playground draws its own cards over the bare painting: it opens the page with ready=none. */
export const onCard = () =>
  new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("ready") !== "none";
