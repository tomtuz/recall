import { C, clamp, ground, n1, TAU, text } from "../kit/draw.js";

const R = 84;
const SLICES = 50;
const SIDE = 300; // the portrait's side on the picture
const [PX, PY] = [-44, -14];
const spot = (share, r) => [n1(r * Math.sin(share * TAU)), n1(-r * Math.cos(share * TAU))];
const slice = (i) => {
  const [a, b] = [spot(i / SLICES + 0.0015, R), spot((i + 1) / SLICES - 0.0015, R)];
  return `<path d="M0 0L${a.join(" ")}A${R} ${R} 0 0 1 ${b.join(" ")}Z" fill="${i ? C.teal : C.clay}" data-m="c${i}"/>`;
};
const layer = (name, x, y, w, h) =>
  `<image href="art:scholar-${name}.webp" x="${n1(PX + x * SIDE)}" y="${n1(PY + y * SIDE)}" width="${n1(w * SIDE)}" height="${n1(h * SIDE)}"/>`;
const NECK = [PX + 0.5 * SIDE, PY + 0.62 * SIDE];
/** eyes closed for a moment, three times in a loop, never evenly */
const lid = (u) => ([0.13, 0.47, 0.52, 0.86].some((t) => Math.abs(u - t) < 0.0065) ? 1 : 0);
/** the head turns about the neck: the part is moved so that the neck stays where it is */
const turn = (r, y) => {
  const a = (r / 360) * TAU;
  return {
    x: NECK[0] - NECK[0] * Math.cos(a) + NECK[1] * Math.sin(a),
    y: y + NECK[1] - NECK[0] * Math.sin(a) - NECK[1] * Math.cos(a),
    r,
  };
};

export default {
  id: "scholar",
  question: "How did a Greek librarian measure the Earth with a shadow?",
  answer: "**He compared two cities.** At noon the Sun stood straight above one, but cast a shadow of 7.2° in the other. That is 1/50 of a circle, so the Earth is 50 times that distance.",
  alt: "A Greek scholar beside the Earth; fifty equal slices of 7.2 degrees fill the whole circle",
  about: "A painted portrait in three layers: it breathes, tilts its head and blinks.",
  seconds: 14,
  still: 0.7,
  control: {
    label: "Slices",
    min: 1,
    max: SLICES,
    step: 1,
    show: (v) => String(Math.round(v)),
    auto: (u) => Math.round(1 + 49 * clamp((u - 0.22) / 0.42)),
  },
  art: {
    "scholar-body.webp": new URL("./art/scholar-body.webp", import.meta.url).href,
    "scholar-head.webp": new URL("./art/scholar-head.webp", import.meta.url).href,
    "scholar-eyes.webp": new URL("./art/scholar-eyes.webp", import.meta.url).href,
  },
  svg: `${ground("#24406b", "#0f1c36", 30, 45)}
<g data-m="body">${layer("body", 0, 0.5406, 1, 0.4594)}</g>
<g data-m="head">${layer("head", 0.3141, 0.1297, 0.3718, 0.525)}<g data-m="lids">${layer("eyes", 0.3594, 0.3297, 0.2797, 0.1)}</g></g>
<g stroke="${C.gold}" stroke-width="2" stroke-linecap="round">${[-68, -44, -20, 0, 20, 44, 68].map((x) => `<path d="M${364 + x} 8V${n1(118 - Math.sqrt(R * R - x * x) * 0.55)}" stroke-dasharray="7 7" opacity="${x ? 0.35 : 0.9}"/>`).join("")}</g>
<g transform="translate(364 152)"><circle r="${R}" fill="#0c1830" stroke="${C.soft}" stroke-opacity=".5"/>${Array.from({ length: SLICES }, (_, i) => slice(i)).join("")}
<path d="M0-${R}V-${R + 20}" stroke="${C.cream}" stroke-width="3.5" stroke-linecap="round"/><path d="M0-${R}V-${R + 20}" stroke="${C.cream}" stroke-width="3.5" stroke-linecap="round" transform="rotate(7.2)"/></g>
${text(364, 264, "1 × 7.2°", { size: 21, bold: 1, at: "middle", part: "sum" })}`,
  moves: [
    { part: "body", every: 4.7, at: (u) => ({ y: 0.9 * Math.sin(u * TAU) }) },
    {
      part: "head",
      at: (u) => turn(1.5 * Math.sin(u * TAU) + 0.7 * Math.sin(u * TAU * 2 + 1), 1.1 * Math.sin(u * TAU * 3 + 0.4)),
    },
    { part: "lids", at: (u) => ({ o: lid(u) }) },
    ...Array.from({ length: SLICES }, (_, i) => ({ part: `c${i}`, at: (_u, n) => ({ o: i < n ? 1 : 0 }) })),
    { part: "sum", at: (_, n) => ({ text: n < SLICES ? `${n} × 7.2°` : "50 × 7.2° = Earth" }) },
  ],
};
