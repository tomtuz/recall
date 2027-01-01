import { aside } from "../kit/aside.js";
import { C } from "../kit/draw.js";

export default {
  id: "cables",
  question: "A video from another continent: does it reach you by satellite?",
  answer: "**Almost never. Over 99% travels through cables on the sea floor.** Many are no thicker than a garden hose.",
  alt: "A turning globe with cables between the continents and light running through them",
  seconds: 36,
  still: 0.09,
  fps: 30,
  canvas: aside(
    () => new Worker(new URL("../kit/cables.worker.js", import.meta.url), { type: "module" }),
    async () => (await import("../kit/cablesPaint.js")).cablesPainter,
  ),
  svg: `
    <text x="304" y="122" font-size="58" font-weight="700" fill="${C.gold}">99%</text>
    <text x="306" y="154" font-size="21" fill="${C.cream}">goes through</text>
    <text x="306" y="180" font-size="21" fill="${C.cream}">sea cables</text>`,
  control: { label: "Turn", min: -180, max: 180, step: 1, show: (v) => `${Math.round(Math.abs(v))}° ${v < 0 ? "W" : "E"}`, auto: (u) => ((u * 360 + 150) % 360) - 180 },
  moves: [],
};
