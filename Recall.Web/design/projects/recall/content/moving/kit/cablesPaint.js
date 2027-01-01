// The turning globe with its cables, on a canvas: in the worker of the cables card, or on the page without one.
import { geoDistance, geoGraticule10, geoInterpolate, geoOrthographic, geoPath, land } from "../vendor/globe.js";
import { C, H, sheet, starsAt, TAU, W } from "./draw.js";

// Real cables between their real landing places; the way in between is simplified.
const CABLES = [
  [[-76, 36.8], [-2.9, 43.4]], // Marea
  [[-73, 40.7], [-4.5, 50.8]], // Grace Hopper
  [[-38.5, -3.7], [-24, 15], [-8.9, 38]], // EllaLink
  [[13.2, -8.8], [-38.5, -3.7]], // SACS
  [[-9.2, 38.6], [-20, 15], [-8, 1], [5, -10], [18.4, -33.9]], // Equiano
  [[-124, 43.1], [180, 48], [140, 35]], // Faster
  [[-118.4, 33.9], [-90, 0], [-76, -28], [-71.6, -33]], // Curie
  [[151.2, -33.9], [174.8, -36.8], [-158, 21.3], [-122, 37]], // Southern Cross
  [[103.8, 1.3], [95, 5.8], [80, 5.5], [55, 13], [43.5, 11.9]], // Sea-Me-We
  [[151.2, -33.9], [156, -10], [144.8, 13.4], [140, 34.5]], // Japan, Guam, Australia
];
const [X, Y, R] = [150, 140, 122];
const grid = geoGraticule10();
const wires = { type: "MultiLineString", coordinates: CABLES };
const spot = (way, t) => {
  const k = Math.min(way.length - 2, Math.floor(t * (way.length - 1)));
  return geoInterpolate(way[k], way[k + 1])(t * (way.length - 1) - k);
};

export function cablesPainter(canvas) {
  const c = canvas.getContext("2d");
  const eye = geoOrthographic().translate([X, Y]).scale(R).clipAngle(90).precision(0.6);
  const path = geoPath(eye, c);
  const back = sheet(1, 1);
  const disc = (on, x, y, r, fill) => {
    on.beginPath();
    on.arc(x, y, r, 0, TAU);
    on.fillStyle = fill;
    on.fill();
  };
  /** light on the globe: rings around a point up and left of its middle */
  const shine = (on, r, stops) => {
    const [x, y] = [X - R + 0.72 * R, Y - R + 0.6 * R];
    const all = on.createRadialGradient(x, y, 0, x, y, r * 2 * R);
    for (const [at, colour] of stops) all.addColorStop(at, colour);
    return all;
  };
  const dim = shine(c, 0.8, [[0.45, "rgba(6,16,38,0)"], [1, "rgba(6,16,38,.62)"]]);
  const size = (width) => {
    canvas.width = back.width = width;
    canvas.height = back.height = Math.round((width * H) / W);
    const b = back.getContext("2d");
    b.scale(width / W, width / W);
    b.fillStyle = C.ink;
    b.fillRect(0, 0, W, H);
    for (const { x, y, r, o } of starsAt(60, 4)) {
      b.globalAlpha = o;
      disc(b, x, y, r, C.cream);
    }
    b.globalAlpha = 1;
    const air = b.createRadialGradient(X, Y, 0, X, Y, R + 14);
    air.addColorStop(0.86, "rgba(105,169,240,.5)");
    air.addColorStop(1, "rgba(105,169,240,0)");
    disc(b, X, Y, R + 14, air);
    disc(b, X, Y, R, shine(b, 0.85, [[0, "#2f6fae"], [0.6, "#17407a"], [1, "#0a1c3e"]]));
    c.scale(width / W, width / W);
    c.lineJoin = c.lineCap = "round";
  };
  const line = (colour, width) => {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.stroke();
  };
  return (time, lon, _held, width) => {
    if (canvas.width !== width) size(width);
    eye.rotate([-lon, -18]);
    c.drawImage(back, 0, 0, W, H);
    c.beginPath();
    path(grid);
    line("rgba(188,215,255,.1)", 0.8);
    c.beginPath();
    path(land);
    c.fillStyle = "#6fa98c";
    c.fill();
    line("#a9d3b4", 0.6);
    disc(c, X, Y, R, dim);
    c.beginPath();
    path(wires);
    line("rgba(244,185,79,.22)", 5);
    line(C.gold, 1.6);
    CABLES.forEach((way, i) => {
      const t = (time / (3 + (i % 3)) + i * 0.17) % 1;
      const place = spot(way, i % 2 ? t : 1 - t);
      if (geoDistance(place, [lon, 18]) > 1.5) return;
      const [x, y] = eye(place);
      disc(c, x, y, 6, "rgba(255,243,207,.3)");
      disc(c, x, y, 2.6, "#fffaf0");
    });
    return false;
  };
}
