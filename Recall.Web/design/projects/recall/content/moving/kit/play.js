// Plays a scene inside a page. One clock for all scenes; a scene off the screen costs nothing.
import { H, W } from "./draw.js";
import { paint } from "./light.js";

let copies = 0;
const running = new Set();
let clock = 0;
let last = 0;
function tick(now) {
  const step = Math.min(500, now - last) / 1000; // a slow device drops pictures, never time
  last = now;
  for (const scene of running) scene.step(step);
  clock = running.size ? requestAnimationFrame(tick) : 0;
}
const wake = () => {
  if (clock) return;
  last = performance.now();
  clock = requestAnimationFrame(tick);
};
const seen = new IntersectionObserver((list) => {
  for (const { target, isIntersecting } of list) target.motionSeen(isIntersecting);
});
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const at = ({ x = 0, y = 0, r = 0, s = 1, sx = s, sy = s }) =>
  `translate(${x.toFixed(2)} ${y.toFixed(2)})${r ? ` rotate(${r.toFixed(2)})` : ""}${sx !== 1 || sy !== 1 ? ` scale(${sx.toFixed(3)} ${sy.toFixed(3)})` : ""}`;

/** Changes a word where it stands. A new text node each picture makes the browser check every :has() rule of
 *  the page again, which cost ten times the drawing. */
export function say(el, words) {
  const text = el.firstChild;
  if (el.childNodes.length !== 1 || text.nodeType !== 3) el.textContent = words;
  else if (text.data !== words) text.data = words;
}

/** The painted pictures of a scene are here: until then its still stays. */
const painted = (art = {}) =>
  Object.values(art).map((src) => Object.assign(new Image(), { src }).decode());

/**
 * Draws `scene` into `box`. `onValue` hears each new value of its one control. On a device that asks for less
 * movement it waits for a press, unless `always`. `box.dataset.still` says when it stands, for a play mark.
 */
export function play(box, scene, { onValue, always } = {}) {
  const id = `m${++copies}-`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${scene.alt}">${scene.svg.replaceAll("§", id).replace(/art:([\w-]+\.webp)/g, (_, name) => scene.art[name])}</svg>`;
  const parts = new Map();
  let light = null;
  if (scene.light || scene.canvas) {
    const canvas = scene.canvas ? document.createElement("canvas") : null;
    light = canvas ? scene.canvas(canvas) : paint(scene.light, scene.most);
    if (!light) throw new Error("This browser cannot draw it.");
    const surface = canvas ?? light.canvas;
    surface.style = "position:absolute;inset:0;width:100%;height:100%";
    // a page may have laid the box over a still already: then its own place stays
    if (getComputedStyle(box).position === "static") box.style.position = "relative";
    box.firstChild.style.position = "relative";
    box.prepend(surface);
  }
  for (const el of box.querySelectorAll("[data-m]")) parts.set(el.dataset.m, { el });
  let time = scene.still * scene.seconds;
  let held = null; // the value the reader set; null = the scene moves by itself
  let paused = calm.matches && !always;
  let waits = paused; // the first press starts at the first moment, not at the still
  let inView = false;
  let due = 0;

  const draw = () => {
    const u = (time / scene.seconds) % 1;
    const value = held ?? scene.control?.auto(u);
    for (const move of scene.moves) {
      const part = parts.get(move.part);
      const pose = move.at(move.every ? (time / move.every + (move.from ?? 0)) % 1 : u, value);
      if ("x" in pose || "y" in pose || "r" in pose || "s" in pose || "sx" in pose || "sy" in pose) {
        const next = at(pose);
        if (next !== part.at) part.el.setAttribute("transform", (part.at = next));
      }
      if ("o" in pose) {
        const next = pose.o.toFixed(2);
        if (next !== part.o) part.el.setAttribute("opacity", (part.o = next));
      }
      if ("d" in pose && pose.d !== part.d) part.el.setAttribute("d", (part.d = pose.d));
      if ("text" in pose && pose.text !== part.text) say(part.el, (part.text = pose.text));
    }
    light?.(time, value, held !== null);
    if (scene.control) onValue?.(value);
  };
  const me = {
    step(seconds) {
      time += seconds;
      due -= seconds;
      if (due > 0) return; // a heavy scene asks for fewer pictures a second
      due = 1 / (scene.fps ?? 60) - 0.004; // a quick screen shows no more of it, only costs more
      draw();
    },
  };
  const settle = () => {
    box.toggleAttribute("data-still", paused && held === null);
    if (inView && !paused && held === null) {
      running.add(me);
      wake();
    } else running.delete(me);
  };
  box.motionSeen = (yes) => {
    inView = yes;
    settle();
  };
  seen.observe(box);
  draw();
  return {
    ready: Promise.all([light?.ready, ...painted(scene.art)]),
    get paused() {
      return paused || held !== null;
    },
    set(value) {
      held = value;
      settle();
      draw();
    },
    /** back to the first moment, moving by itself */
    again() {
      time = 0;
      held = null;
      settle();
      draw();
    },
    toggle() {
      if (held !== null) paused = false;
      else paused = !paused;
      if (waits) time = 0;
      waits = false;
      held = null;
      settle();
    },
    stop() {
      running.delete(me);
      seen.unobserve(box);
      light?.end();
      box.replaceChildren();
    },
  };
}
