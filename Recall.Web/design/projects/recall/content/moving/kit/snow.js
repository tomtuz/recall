// JavaScript reference implementation matching snow.wasm; cards use the WebAssembly module.
const N = 256;
const MID = 128;
const REACH = 108;
export const PX = 520;

export function snowJs() {
  const s = new Float32Array(N * N);
  const free = new Float32Array(N * N);
  const ice = new Float32Array(N * N);
  const from = new Int32Array(N);
  const to = new Int32Array(N);
  const out = new Uint32Array(PX * PX);
  let edge = 1;
  return {
    bytes: new Uint8ClampedArray(out.buffer),
    start(damp) {
      s.fill(damp);
      ice.fill(0);
      s[128 * N + 128] = ice[128 * N + 128] = 1;
      for (let r = 1; r < N - 1; r++) {
        const y = (r - MID) * 0.8660254;
        const wide = REACH * REACH - y * y;
        const half = Math.sqrt(Math.max(0, wide));
        const mid = MID - (r - MID) * 0.5;
        from[r] = wide > 0 ? Math.trunc(mid - half) + 1 : 1;
        to[r] = wide > 0 ? Math.min(Math.trunc(mid + half) + 1, N - 1) : 1;
      }
      edge = 1;
    },
    grow(steps, gain) {
      for (let done = 0; done < steps; done++) {
        if (edge > REACH * 0.94) return done;
        free.set(s);
        const low = 127 - edge;
        const high = 129 + edge;
        for (let r = low; r <= high; r++)
          for (let i = r * N + low, end = r * N + high; i <= end; i++) {
            const wet = ice[i] + ice[i - 1] + ice[i + 1] + ice[i - N] + ice[i - N + 1] + ice[i + N] + ice[i + N - 1];
            free[i] = wet > 0 ? 0 : s[i];
          }
        for (let r = 20; r < N - 20; r++)
          for (let i = r * N + from[r], end = r * N + to[r]; i < end; i++) {
            const me = free[i];
            const around = (free[i - 1] + free[i + 1] + free[i - N] + free[i - N + 1] + free[i + N] + free[i + N - 1]) * (0.5 / 6);
            s[i] = (me === 0 ? s[i] + gain : 0) + me * 0.5 + around + 1e-20; // tiny numbers near 0 would be slow
          }
        for (let r = low; r <= high; r++)
          for (let i = r * N + low, end = r * N + high; i <= end; i++) ice[i] = s[i] >= 1 ? 1 : 0;
        while (ice[128 * N + 128 + edge] > 0) edge++;
      }
      return steps;
    },
    paint() {
      const scale = (REACH * 2) / PX;
      const tall = (i) => ice[i] * (0.55 + 0.45 * Math.min(1, s[i] - 1));
      for (let y = 0; y < PX; y++) {
        const r = MID + (y - PX * 0.5) * scale * 1.1547005;
        const ri = Math.trunc(r);
        const fr = r - ri;
        for (let x = 0; x < PX; x++) {
          const q = MID + (x - PX * 0.5) * scale - (r - MID) * 0.5;
          const i = y * PX + x;
          if (q < 2 || q > 253 || ri < 2 || ri > 252) {
            out[i] = 0;
            continue;
          }
          const qi = Math.trunc(q);
          const fq = q - qi;
          const at = ri * N + qi;
          const [a, b, c, d] = [tall(at), tall(at + 1), tall(at + N), tall(at + N + 1)];
          const h = (a + (b - a) * fq) * (1 - fr) + (c + (d - c) * fq) * fr;
          const slope = ((b - a) * (1 - fr) + (d - c) * fr) * 0.7 + ((c - a) * (1 - fq) + (d - b) * fq) * 0.9;
          const cover = Math.min(1, h * 2.4);
          const lit = Math.min(1, Math.max(0.12, 0.42 + h * 0.4 + slope * 0.75));
          const part = (low, high) => Math.trunc(low + (high - low) * lit);
          out[i] = (Math.trunc(cover * 255) << 24) | (part(196, 255) << 16) | (part(112, 250) << 8) | part(52, 240);
        }
      }
    },
  };
}

/** The same four calls from the binary. */
export async function snowBinary(source) {
  const { instance } = await WebAssembly.instantiate(source);
  const { memory, pixels, start, grow, paint } = instance.exports;
  return { bytes: new Uint8ClampedArray(memory.buffer, pixels(), PX * PX * 4), start, grow, paint };
}
