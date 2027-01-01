import { C, clamp, ground, span, text } from "../kit/draw.js";

const GREY = "rgb(120,120,120)";
const SHADE = 0.63; // what the shadow leaves of the light
const at = (col, row) => [150 + col * 46 - row * 27, 92 + row * 31 + col * 9];
const tile = (col, row, fill, part) => {
  const p = [at(col, row), at(col + 1, row), at(col + 1, row + 1), at(col, row + 1)];
  return `<path d="M${p.map((q) => q.join(" ")).join("L")}Z" fill="${fill}"${part ? ` data-m="${part}"` : ""}/>`;
};
const mid = (col, row) => {
  const [a, b] = [at(col, row), at(col + 1, row + 1)];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
};
// dark squares in the light are 120; light squares are 190, and 190 in shadow is 120 again
const dark = (col, row) => (col + row) % 2 === 1;
const A = [1, 0];
const B = [2, 2];
const board = Array.from({ length: 5 }, (_, row) =>
  Array.from({ length: 5 }, (_, col) => tile(col, row, dark(col, row) ? GREY : "rgb(190,190,190)")).join(""),
).join("");
const [ax, ay] = mid(...A);
const [bx, by] = mid(...B);

export default {
  id: "greys",
  question: "Two squares on a chessboard, one in a shadow. Which one is darker?",
  answer: "**Neither: both are the same grey.** Your brain sees a shadow over B and corrects for it, so B seems lighter.",
  alt: "A chessboard with a shadow; when the rest fades away, squares A and B are the same grey",
  about: "Drag to take the rest away. The two squares never change.",
  seconds: 9,
  still: 0.6,
  control: {
    label: "Take the rest away",
    min: 0,
    max: 100,
    step: 1,
    show: (v) => `${Math.round(v)}%`,
    auto: (u) => 100 * (span(u, 0.04, 0.44) - span(u, 0.68, 0.94)),
  },
  svg: `${ground("#2b3a63", C.ink, 50, 45)}<defs><filter id="§blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>
<linearGradient id="§can"><stop offset="0" stop-color="#8fdccb"/><stop offset=".45" stop-color="#4aa596"/><stop offset="1" stop-color="#1c5b55"/></linearGradient>
<clipPath id="§board"><path d="M${[at(0, 0), at(5, 0), at(5, 5), at(0, 5)].map((q) => q.join(" ")).join("L")}Z"/></clipPath></defs>
<g data-m="rest">${board}<g clip-path="url(#§board)"><path d="M352 106L120 168L70 262L250 300L400 190Z" fill="#000" opacity="${(1 - SHADE).toFixed(2)}" filter="url(#§blur)"/></g></g>
${tile(...A, GREY)}${tile(...B, GREY)}
<g data-m="can"><path d="M322 62V168A40 14 0 0 0 402 168V62Z" fill="url(#§can)"/><ellipse cx="362" cy="62" rx="40" ry="14" fill="#a9e6d8"/></g>
${text(ax, ay + 7, "A", { size: 20, bold: 1, fill: "#fff", at: "middle" })}${text(bx, by + 7, "B", { size: 20, bold: 1, fill: "#fff", at: "middle" })}
<g data-m="same">${text(240, 262, "the same grey", { size: 21, bold: 1, at: "middle", fill: C.gold })}</g>`,
  moves: [
    { part: "rest", at: (_, v) => ({ o: 1 - v / 100 }) },
    { part: "can", at: (_, v) => ({ o: 1 - v / 100 }) },
    { part: "same", at: (_, v) => ({ o: clamp((v - 80) / 20) }) },
  ],
};
