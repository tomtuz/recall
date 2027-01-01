import { C, H, n1, TAU, text, W } from "../kit/draw.js";

const LONG = 240; // one wave, crest to crest
const HIGH = 20; // how far the water swings at the top
const K = TAU / LONG;
const TOP = 112;
const EVERY = 4;
const swing = (deep) => HIGH * Math.exp(-K * deep);
/** where the water that rests at x, `deep` below the surface is, at moment u of one wave */
const drop = (x, deep, u) => {
  const a = K * x - u * TAU;
  return { x: -swing(deep) * Math.sin(a), y: -swing(deep) * Math.cos(a) };
};
const surface = (deep) => {
  let d = "";
  for (let x = -LONG; x <= W + LONG; x += 8) {
    const at = drop(x, deep, 0);
    d += `${d ? "L" : "M"}${n1(x + at.x)} ${n1(TOP + deep + at.y)}`;
  }
  return `${d}V${H}H${-LONG}Z`;
};
const LAYERS = [0, 34, 78];
const DROPS = [];
for (const deep of [14, 46, 84, 128])
  for (let x = 30; x < W; x += 60) DROPS.push({ name: `p${deep}-${x}`, x, deep, star: x === 330 });
const DUCK = 210;

export default {
  id: "wave",
  question: "A wave rolls towards the beach. Does the water travel with it?",
  answer: "**No, only the energy does.** The water itself moves in a circle and ends up almost where it began.",
  alt: "Waves roll to the right while a duck and the drops below only move in circles",
  about: "Follow one bright drop. The wave passes, the drop comes back.",
  seconds: EVERY,
  still: 0.2,
  control: {
    label: "Time",
    min: 0,
    max: EVERY,
    step: 0.05,
    show: (v) => `${v.toFixed(1)} s`,
    auto: (u) => u * EVERY,
  },
  svg: `<defs><linearGradient id="§sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a2b50"/><stop offset=".45" stop-color="#e6a77c"/></linearGradient>
<linearGradient id="§w0" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4fb0c4"/><stop offset="1" stop-color="#123a63"/></linearGradient>
<linearGradient id="§w1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f7098"/><stop offset="1" stop-color="#0d2747"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#§sky)"/><circle cx="388" cy="66" r="17" fill="#fff1cf"/>
<g data-m="duck"><path d="M-22-8C-20 7 14 9 21-3C24-9 22-14 17-13C11-12 7-12 3-16C-2-24-4-22-3-29C-2-39-17-41-21-32L-30-28L-21-25C-20-20-23-16-22-8Z" fill="${C.gold}"/><path d="M-21-32L-31-28L-21-26Z" fill="${C.clay}"/><circle cx="-14" cy="-32" r="2" fill="${C.ink}"/><path d="M0-11C6-3 13-4 18-9" fill="none" stroke="#c98a2b" stroke-width="2.5" stroke-linecap="round"/></g>
${LAYERS.map((deep, i) => `<path d="${surface(deep)}" fill="url(#§w${i ? 1 : 0})" opacity="${i ? 0.5 : 0.94}" data-m="s${deep}"/>`).join("")}
<g fill="none" stroke="#fff" stroke-opacity=".22" stroke-dasharray="3 4">${DROPS.filter((d) => d.x % 120 === 90).map((d) => `<circle cx="${d.x}" cy="${TOP + d.deep}" r="${n1(swing(d.deep))}"/>`).join("")}</g>
${DROPS.map((d) => `<circle cx="${d.x}" cy="${TOP + d.deep}" r="${d.star ? 6 : 3.2}" fill="${d.star ? C.gold : "#d8f3f5"}" data-m="${d.name}"/>`).join("")}
<g data-m="arrow" opacity=".9">${text(24, 40, "the wave moves on", { size: 21 })}<path d="M214 33H246M238 26L247 33L238 40" fill="none" stroke="${C.cream}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></g>`,
  moves: [
    ...LAYERS.map((deep) => ({ part: `s${deep}`, at: (_, s) => ({ x: (s / EVERY) * LONG }) })),
    ...DROPS.map((d) => ({ part: d.name, at: (_, s) => drop(d.x, d.deep, s / EVERY) })),
    {
      part: "duck",
      at(_, s) {
        const u = s / EVERY;
        const p = drop(DUCK, 0, u);
        return { x: DUCK + p.x, y: TOP + p.y, r: 15 * Math.sin(K * DUCK - u * TAU) };
      },
    },
  ],
};
