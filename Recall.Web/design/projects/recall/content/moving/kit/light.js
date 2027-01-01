// A scene painted with the graphics chip: water, light, fields. WebGL 2 without a library, beside the page.
import { chip } from "./chip.js";

let spare = null; // one opened canvas goes from card to card
let idle; // and closes when no card has wanted it for 20 seconds
const frame = () => new Promise((done) => requestAnimationFrame(done));

function open() {
  const canvas = document.createElement("canvas");
  if (!canvas.transferControlToOffscreen || !globalThis.Worker) {
    const here = chip(canvas);
    const ask = async ({ light, draw, wipe }) => {
      if (light) here.take(light);
      if (draw) here.draw(...draw);
      if (wipe) here.wipe();
    };
    return here && { canvas, ask, end: here.end };
  }
  const worker = new Worker(new URL("./light.worker.js", import.meta.url), { type: "module" });
  const waiting = new Map();
  let asked = 0;
  worker.onmessage = ({ data: { of, error } }) => {
    const asker = waiting.get(of);
    if (!asker) return;
    const [done, fail] = asker;
    waiting.delete(of);
    if (error) fail(new Error(error));
    else done();
  };
  const lost = () => new Error("The drawing helper did not start.");
  worker.onerror = () => {
    surface.broken = true;
    for (const [, fail] of waiting.values()) fail(lost());
    waiting.clear();
  };
  const ask = (what, hand = []) =>
    new Promise((done, fail) => {
      if (surface.broken) return fail(lost());
      waiting.set(++asked, [done, fail]);
      worker.postMessage({ ...what, of: asked }, hand);
    });
  const theirs = canvas.transferControlToOffscreen();
  let first = { canvas: theirs };
  const surface = {
    canvas,
    broken: false,
    ask(what) {
      const all = { ...first, ...what };
      const hand = first ? [theirs] : [];
      first = null;
      return ask(all, hand);
    },
    end: () => worker.terminate(),
  };
  return surface;
}

/** Gives back draw(time, value) with its `canvas` and `ready`, or null where the browser has no WebGL 2. */
export function paint(light, most = 960) {
  if (spare?.broken) spare.end();
  const surface = spare && !spare.broken ? spare : open();
  spare = null;
  clearTimeout(idle);
  if (!surface) return null;
  const { canvas } = surface;
  let ended = false;
  let settled = false; // the first picture is drawn: only then may another card have the canvas
  let busy = true;
  let latest = null;
  const send = async () => {
    busy = true;
    // a chip that is behind gets only the newest moment
    while (latest && !ended) {
      const [t, v] = latest;
      latest = null;
      const width = Math.min(most, Math.round(canvas.clientWidth * devicePixelRatio)) || 480;
      await surface.ask({ draw: [width, Math.round((width * 280) / 480), t, v] });
    }
    busy = false;
  };
  const fail = () => (surface.broken = true);
  const draw = (t, v) => {
    latest = [t, v];
    if (!busy && !ended) send().catch(fail);
  };
  draw.canvas = canvas;
  const recycle = () => {
    if (spare || surface.broken) return surface.end();
    spare = surface;
    surface.ask({ wipe: true }).catch(fail);
    idle = setTimeout(() => {
      spare = null;
      surface.end();
    }, 20_000);
  };
  // ready = the first picture is on the screen, not only drawn: until then the canvas shows what it had
  const first = surface
    .ask({ light })
    .then(send)
    .then(() => ended || surface.ask({ shown: true }));
  draw.ready = first.then(frame).then(frame);
  draw.ready.catch(() => {}); // told below
  first.catch(fail).then(() => {
    settled = true;
    if (ended) recycle();
  });
  draw.end = () => {
    if (ended) return;
    ended = true;
    canvas.remove();
    if (settled) recycle();
  };
  return draw;
}
