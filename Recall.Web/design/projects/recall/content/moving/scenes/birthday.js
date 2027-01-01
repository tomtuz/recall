import { C, clamp, ground, n1, TAU, text } from "../kit/draw.js";

const MOST = 50;
const R = 104;
const TURN = TAU * 0.381966; // the golden angle: every newcomer lands in the widest gap
const SEAT = Array.from({ length: MOST }, (_, i) => [
  n1(R * Math.cos(i * TURN - Math.PI / 2)),
  n1(R * Math.sin(i * TURN - Math.PI / 2)),
]);
const chance = (n) => {
  let none = 1;
  for (let i = 1; i < n; i++) none *= 1 - i / 365;
  return 1 - none;
};
const fan = (i) => SEAT.slice(0, i).map(([x, y]) => `M${SEAT[i][0]} ${SEAT[i][1]}L${x} ${y}`).join("");
const TALL = 200;

export default {
  id: "birthday",
  question: "How many people must be in a room before two probably share a birthday?",
  answer: "**Only 23.** They form 253 pairs, and each pair is a chance for a match. Together that gives 50.7%.",
  alt: "Each new person adds a line to everyone else; at 23 people the chance passes one half",
  about: "Drag the number of people and watch the pairs grow.",
  seconds: 12,
  still: 0.8,
  control: {
    label: "People",
    min: 3,
    max: MOST,
    step: 1,
    show: (v) => String(Math.round(v)),
    auto: (u) => Math.round(3 + 20 * clamp((u - 0.05) / 0.6) ** 0.8),
  },
  svg: `${ground("#24315f", C.ink, 32, 50)}<g transform="translate(150 140)"><g fill="none" stroke="${C.teal}" stroke-width=".8" stroke-opacity=".6">${SEAT.map((_, i) => (i ? `<path d="${fan(i)}" data-m="f${i}"/>` : "")).join("")}</g>
${SEAT.map(([x, y], i) => `<g transform="translate(${x} ${y})"><g data-m="p${i}"><circle r="6.5" fill="${C.gold}" stroke="${C.ink}" stroke-width="2"/></g></g>`).join("")}</g>
<g transform="translate(300 40)"><rect width="16" height="${TALL}" rx="8" fill="#ffffff14"/><clipPath id="§tube"><rect width="16" height="${TALL}" rx="8"/></clipPath><g clip-path="url(#§tube)"><rect width="16" height="${TALL}" fill="${C.clay}" data-m="level"/></g>
<path d="M-6 ${TALL / 2}H150" stroke="${C.cream}" stroke-opacity=".5" stroke-dasharray="4 5"/>${text(150, TALL / 2 - 8, "half", { size: 19, fill: C.soft, at: "end" })}</g>
${text(334, 72, "2", { size: 40, bold: 1, part: "share" })}${text(334, 95, "chance", { size: 20, fill: C.soft })}
${text(334, 196, "1", { size: 30, bold: 1, fill: C.teal, part: "pairs" })}${text(334, 219, "pairs", { size: 20, fill: C.soft })}`,
  moves: [
    ...SEAT.flatMap((_, i) => [
      { part: `p${i}`, at: (_u, n) => ({ s: i < n ? 1 : 0.01, o: i < n ? 1 : 0 }) },
      ...(i ? [{ part: `f${i}`, at: (_u, n) => ({ o: i < n ? 1 : 0 }) }] : []),
    ]),
    { part: "level", at: (_, n) => ({ y: TALL * (1 - chance(n)) }) },
    { part: "share", at: (_, n) => ({ text: `${Math.round(chance(n) * 100)}%` }) },
    { part: "pairs", at: (_, n) => ({ text: String((n * (n - 1)) / 2) }) },
  ],
};
