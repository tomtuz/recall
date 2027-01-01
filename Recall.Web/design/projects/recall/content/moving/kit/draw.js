// Shared colours and small helpers of all scenes. A scene is 480 by 280 units and scales to any size.
export const W = 480;
export const H = 280;
export const C = {
  ink: "#0b1324",
  night: "#14213d",
  line: "#3b4d74",
  soft: "#9fb0d0",
  cream: "#f6ecd9",
  gold: "#f4b94f",
  clay: "#e0704c",
  teal: "#63c3b6",
  sea: "#2b6ea6",
};

export const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
/** 0 before a, 1 after b, a soft step between */
export const span = (u, a, b) => {
  const n = clamp((u - a) / (b - a));
  return n * n * (3 - 2 * n);
};
/** from a to b, `t` between 0 and 1 */
export const mix = (a, b, t) => a + (b - a) * t;
/** a canvas nobody sees; older iPhones have only the page's own kind */
export const sheet = (width, height) =>
  globalThis.OffscreenCanvas
    ? new OffscreenCanvas(width, height)
    : Object.assign(document.createElement("canvas"), { width, height });
export const TAU = Math.PI * 2;
export const n1 = (n) => Math.round(n * 10) / 10;

/** the dark ground every scene stands on; ids carry § so that two copies on a page never mix */
export const ground = (from = "#1b2c52", to = C.ink, x = 50, y = 40) =>
  `<defs><radialGradient id="§bg" cx="${x}%" cy="${y}%" r="75%"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#§bg)"/>`;

/** a lit ball: light falls from the upper left unless told otherwise */
export const ball = (id, light, mid, dark, fx = 35, fy = 30) =>
  `<radialGradient id="§${id}" cx="${fx}%" cy="${fy}%" r="75%"><stop offset="0" stop-color="${light}"/><stop offset=".45" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/></radialGradient>`;

export const starsAt = (count, seed = 1) => {
  let s = seed * 9301;
  const next = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  return Array.from({ length: count }, () => ({ x: n1(next() * W), y: n1(next() * H), r: (0.4 + next() * 0.8).toFixed(1), o: (0.25 + next() * 0.55).toFixed(2) }));
};
export const stars = (count, seed) =>
  `<g fill="${C.cream}">${starsAt(count, seed)
    .map(({ x, y, r, o }) => `<circle cx="${x}" cy="${y}" r="${r}" opacity="${o}"/>`)
    .join("")}</g>`;

export const text = (x, y, words, { size = 15, fill = C.cream, at = "start", bold = 0, part } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${at}"${bold ? ' font-weight="700"' : ""}${part ? ` data-m="${part}"` : ""}>${words}</text>`;
