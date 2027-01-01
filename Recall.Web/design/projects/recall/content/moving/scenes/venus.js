import { ball, C, clamp, ground, span, stars, TAU, text } from "../kit/draw.js";

const YEAR = 224.7;
const SPIN = 243;
const R = 88;
const bar = (y, name, colour) =>
  `<g transform="translate(296 ${y})">${text(0, 0, name, { size: 20, fill: C.soft })}<rect y="10" width="152" height="10" rx="5" fill="#ffffff14"/>
<clipPath id="§c${y}"><rect y="10" width="152" height="10" rx="5"/></clipPath><g clip-path="url(#§c${y})"><rect x="-152" y="10" width="152" height="10" rx="5" fill="${colour}" data-m="bar${y}"/></g></g>`;

export default {
  id: "venus",
  question: "On which planet is a day longer than a year?",
  answer: "**Venus.** It needs 243 Earth days to spin once, but only 225 to travel around the Sun.",
  alt: "Venus finishes its trip around the Sun before it has turned once",
  about: "Drag the day: the trip closes first, the pin still has not come round.",
  seconds: 13,
  still: 0.62,
  control: {
    label: "Earth days",
    min: 0,
    max: SPIN,
    step: 1,
    show: (v) => String(Math.round(v)),
    auto: (u) => SPIN * clamp((u - 0.05) / 0.77),
  },
  svg: `${ground("#1d2b55", "#070c1a", 30, 50)}${stars(60, 5)}<defs>${ball("v", "#fff3d2", "#e6b468", "#74481f")}
<radialGradient id="§glow"><stop offset="0" stop-color="#ffd98a" stop-opacity=".9"/><stop offset=".4" stop-color="#f7a63c" stop-opacity=".3"/><stop offset="1" stop-color="#f7a63c" stop-opacity="0"/></radialGradient></defs>
<g transform="translate(142 144)"><circle r="${R}" fill="none" stroke="${C.soft}" stroke-opacity=".25" stroke-width="2"/>
<circle r="60" fill="url(#§glow)"/><circle r="20" fill="#ffd76e"/>
<g data-m="venus"><g data-m="spin"><path d="M0-20V-40" stroke="${C.clay}" stroke-width="3" stroke-linecap="round"/><circle cy="-42" r="5" fill="${C.clay}"/><circle r="21" fill="url(#§v)"/><path d="M-19-7Q0 2 19-8M-20 5Q-2 13 18 9" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3"/><circle cy="-15" r="3" fill="${C.clay}"/></g></g></g>
${bar(92, "Year", C.gold)}${bar(158, "Day", C.clay)}
<g data-m="done">${text(448, 92, "225 days", { size: 20, at: "end", bold: 1, fill: C.gold })}</g><g data-m="done2">${text(448, 158, "243 days", { size: 20, at: "end", bold: 1, fill: C.clay })}</g>`,
  moves: [
    {
      part: "venus",
      at(_, day) {
        const a = -Math.PI / 2 - (day / YEAR) * TAU;
        return { x: R * Math.cos(a), y: R * Math.sin(a) };
      },
    },
    { part: "spin", at: (_, day) => ({ r: (day / SPIN) * 360 }) },
    { part: "bar92", at: (_, day) => ({ x: 152 * clamp(day / YEAR) }) },
    { part: "bar158", at: (_, day) => ({ x: 152 * clamp(day / SPIN) }) },
    { part: "done", at: (_, day) => ({ o: span(day, YEAR - 1, YEAR + 2) }) },
    { part: "done2", at: (_, day) => ({ o: span(day, SPIN - 3, SPIN) }) },
  ],
};
