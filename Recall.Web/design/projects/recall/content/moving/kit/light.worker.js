// Draws a scene's light away from the page: opening the chip and translating a scene take 50 to 400 ms,
// and the page must not stand still meanwhile. Answers every message, so the page never sends two at once.
import { chip } from "./chip.js";

let mine = null;
const frame = () => new Promise((done) => (self.requestAnimationFrame ?? setTimeout)(done));
self.onmessage = async ({ data }) => {
  try {
    if (data.canvas) mine = chip(data.canvas);
    if (!mine) throw new Error("This browser cannot draw it.");
    if (data.light) mine.take(data.light);
    if (data.draw) mine.draw(...data.draw);
    if (data.wipe) mine.wipe();
    if (data.shown) for (let i = 0; i < 2; i += 1) await frame(); // then the picture has left for the screen
    self.postMessage({ of: data.of });
  } catch (error) {
    self.postMessage({ of: data.of, error: String(error) });
  }
};
