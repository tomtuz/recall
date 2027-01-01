import { aside } from "../kit/aside.js";

export default {
  id: "snow",
  question: "Why do snowflakes have six sides?",
  answer: "**Water molecules lock into hexagons when they freeze.** The flake grows outward from that tiny six-sided start.",
  alt: "A snowflake grows from one speck, and its arms branch out in six directions",
  seconds: 24, // three flakes of 8 seconds
  still: 0.3,
  fps: 24, // the ice changes little between two frames
  canvas: aside(
    () => new Worker(new URL("../kit/snow.worker.js", import.meta.url), { type: "module" }),
    async () => (await import("../kit/snowPaint.js")).snowPainter(),
  ),
  svg: "",
  moves: [],
  control: { label: "Another flake", min: 1, max: 40, step: 1, show: (n) => `No. ${n}`, auto: (u) => [2, 13, 37][Math.min(2, Math.floor(u * 3))] },
};
