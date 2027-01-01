import { C, clamp, ground, mix, span, text } from "../kit/draw.js";

// The three equally likely games, one per row. You always start with the first door; the prize is behind another each time.
const ROWS = [52, 134, 216];
const COLS = [48, 118, 188];
const OPENS = [1, 2, 1]; // the empty door the host opens in each game
const ENDS = [2, 1, 2]; // where switching leads
const prize = `<circle r="21" fill="url(#§glow)"/><path d="M0-13L3.8-4.6L13-3.8L6 2.3L8.2 11.3L0 6.5L-8.2 11.3L-6 2.3L-13-3.8L-3.8-4.6Z" fill="${C.gold}"/>`;
const door = (game, col) =>
  `<g transform="translate(${COLS[col]} ${ROWS[game]})"><rect x="-23" y="-34" width="46" height="68" rx="3" fill="#0a1226"/>${game === col ? prize : ""}
<g transform="translate(-23 0)"><g data-m="d${game}${col}"><rect y="-34" width="46" height="68" rx="3" fill="url(#§wood)"/><rect x="8" y="-26" width="30" height="24" rx="2" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1.6"/><rect x="8" y="5" width="30" height="21" rx="2" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1.6"/><circle cx="40" cy="1" r="2.4" fill="${C.cream}"/>${game === col ? `<g transform="translate(23 -2) scale(.8)" opacity=".5">${prize}</g>` : ""}</g></g></g>`;
const SAYS = [["The prize can be", "in three places"], ["You pick", "the first door"], ["The host opens", "an empty door"], ["Now you", "switch"]];

export default {
  id: "doors",
  question: "Three doors, one prize. You pick one, and the host opens an empty one. Should you switch?",
  answer: "**Yes. Switching wins two times out of three.** Your first pick is right only one time in three. The host's hint changes nothing about that.",
  alt: "The three possible games side by side: switching loses in the first and finds the prize in the other two",
  seconds: 13,
  still: 0.86,
  control: {
    label: "Step",
    min: 0,
    max: 4,
    step: 0.02,
    show: (v) => ["Start", "Pick", "Host", "Switch", "Result"][Math.min(4, Math.floor(v + 0.02))],
    auto: (u) => 0.98 * span(u, 0.02, 0.12) + span(u, 0.22, 0.32) + span(u, 0.4, 0.52) + 1.02 * span(u, 0.58, 0.68),
  },
  svg: `${ground("#24315f", C.ink, 30, 50)}<defs><linearGradient id="§wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4d86a8"/><stop offset="1" stop-color="#2a5577"/></linearGradient>
<radialGradient id="§glow"><stop offset="0" stop-color="#ffd98a" stop-opacity=".75"/><stop offset="1" stop-color="#f7a63c" stop-opacity="0"/></radialGradient></defs>
${ROWS.map((_, g) => COLS.map((__, c) => door(g, c)).join("")).join("")}
${ROWS.map((_, g) => `<g data-m="ring${g}"><rect x="-28" y="-38" width="56" height="76" rx="7" fill="none" stroke="${C.cream}" stroke-width="3.5"/></g>`).join("")}
${ROWS.map((y, g) => `<g transform="translate(244 ${y})"><g data-m="end${g}"><circle r="16" fill="${g ? C.teal : "#5b6788"}"/><path d="${g ? "M-7 0L-2 6L8-6" : "M-5-5L5 5M5-5L-5 5"}" fill="none" stroke="${C.ink}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></g></g>`).join("")}
<g data-m="sum">${text(288, 132, "2 of 3", { size: 52, bold: 1, fill: C.teal })}${text(290, 163, "win by switching", { size: 21 })}</g>
${SAYS.map((words, i) => `<g data-m="say${i}">${words.map((line, n) => text(290, 128 + n * 29, line, { size: 23, bold: 1 })).join("")}</g>`).join("")}`,
  moves: [
    ...ROWS.flatMap((y, g) => [
      { part: `d${g}${OPENS[g]}`, at: (_, v) => ({ sx: mix(1, 0.14, span(v, 1.1, 1.9)) }) },
      { part: `d${g}${ENDS[g]}`, at: (_, v) => ({ sx: mix(1, 0.14, span(v, 3.1, 3.8)) }) },
      { part: `ring${g}`, at: (_, v) => ({ x: mix(COLS[0], COLS[ENDS[g]], span(v, 2.1, 2.9)), y, o: span(v, 0.2, 0.8) }) },
      { part: `end${g}`, at: (_, v) => ({ s: Math.max(0.01, span(v, 3.4, 3.9)), o: v > 3.4 ? 1 : 0 }) },
    ]),
    { part: "sum", at: (_, v) => ({ o: span(v, 3.5, 3.95) }) },
    ...SAYS.map((_, i) => ({ part: `say${i}`, at: (_u, v) => ({ o: clamp(1 - Math.abs(v - i) * 2.4) }) })),
  ],
};
