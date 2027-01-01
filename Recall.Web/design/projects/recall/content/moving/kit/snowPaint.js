// Grows a flake and shows it: in the worker of the snow card, or on the page where there is no worker.
import { sheet } from "./draw.js";
import { PX, snowBinary } from "./snow.js";

export const AIR = [0.001, 0.0005, 0.002, 0.003];
export const TURN = 8; // seconds for one flake
export const binary = async () => snowBinary(await (await fetch(new URL("../vendor/snow.wasm", import.meta.url))).arrayBuffer());

export const snowPainter = (load = binary) => async (canvas) => {
  const flake = await load();
  canvas.width = 960;
  canvas.height = 560;
  const c = canvas.getContext("2d");
  const small = sheet(PX, PX);
  const s = small.getContext("2d");
  const sky = c.createRadialGradient(480, 280, 40, 480, 280, 560);
  sky.addColorStop(0, "#223a6b");
  sky.addColorStop(1, "#0b1324");
  const show = () => {
    flake.paint();
    s.putImageData(new ImageData(flake.bytes.slice(), PX, PX), 0, 0);
    c.fillStyle = sky;
    c.fillRect(0, 0, 960, 560);
    c.drawImage(small, 210, 10, 540, 540);
  };
  let seen = "";
  let steps = 0;
  let done = false;
  return (time, number, held) => {
    const gain = AIR[number % 4];
    const local = time % TURN;
    const now = `${number}${held}${held ? "" : Math.floor(time / TURN)}`;
    if (now !== seen || (!held && local * 190 < steps - 200)) {
      [seen, steps, done] = [now, 0, false];
      flake.start(0.5 + number * 0.0075);
    }
    if (done) return false;
    if (held) {
      // the reader waits for this one: it grows as fast as it can, shown every 9 ms
      const until = performance.now() + 9;
      do done = flake.grow(6, gain) < 6;
      while (!done && performance.now() < until);
    } else {
      const next = Math.min(40, Math.floor(local * 190) - steps);
      if (next > 0) done = flake.grow(next, gain) < next;
      steps += Math.max(0, next);
    }
    show();
    return held && !done;
  };
};
