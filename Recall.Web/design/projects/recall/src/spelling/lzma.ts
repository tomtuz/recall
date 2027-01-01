// Unpacks a .lzma file (LZMA 1, its size in the header): the spell checker's files weigh a third
// less than as gzip, which is all a browser unpacks by itself. tools/app_small.py makes them.

const LENGTHS = 2 + 16 * 8 * 2 + 256; // one length coder: two choices, short and middle per place, long
const AT = {
  match: 0,
  rep: 192,
  repG0: 204,
  repG1: 216,
  repG2: 228,
  rep0Long: 240,
  slot: 432,
  special: 688,
  align: 816,
  matchLength: 832,
  repLength: 832 + LENGTHS,
  literal: 832 + LENGTHS * 2,
};

export function unlzma(file: Uint8Array): Uint8Array<ArrayBuffer> {
  const head = new DataView(file.buffer, file.byteOffset, 18);
  const props = head.getUint8(0);
  const lc = props % 9;
  const lp = Math.floor(props / 9) % 5;
  const places = (1 << Math.floor(props / 45)) - 1;
  const size = head.getUint32(5, true);
  if (props >= 225 || head.getUint32(9, true)) throw new Error("not a packed file of ours");
  const out = new Uint8Array(size);
  const chance = new Uint16Array(AT.literal + (0x300 << (lc + lp))).fill(1024);
  let range = 0xffffffff;
  let code = head.getUint32(14); // after the header and an empty byte
  let next = 18;

  function fill() {
    if (range >= 0x1000000) return;
    if (next >= file.length) throw new Error("the packed file ends too early");
    range = (range << 8) >>> 0;
    code = ((code << 8) | file[next++]) >>> 0;
  }
  function bit(at: number): 0 | 1 {
    const p = chance[at];
    const bound = (range >>> 11) * p;
    if (code < bound) {
      range = bound;
      chance[at] = p + ((2048 - p) >> 5);
      fill();
      return 0;
    }
    range -= bound;
    code -= bound;
    chance[at] = p - (p >> 5);
    fill();
    return 1;
  }
  function tree(at: number, bits: number): number {
    let node = 1;
    for (let i = 0; i < bits; i++) node = node * 2 + bit(at + node);
    return node - (1 << bits);
  }
  /** The same, the lowest bit first. */
  function backwards(at: number, bits: number): number {
    let node = 1;
    let value = 0;
    for (let i = 0; i < bits; i++) {
      const one = bit(at + node);
      node = node * 2 + one;
      value += one << i;
    }
    return value;
  }
  function plain(bits: number): number {
    let value = 0;
    for (let i = 0; i < bits; i++) {
      range >>>= 1;
      const one = code >= range ? 1 : 0;
      if (one) code -= range;
      value = value * 2 + one;
      fill();
    }
    return value;
  }
  function length(at: number, place: number): number {
    if (!bit(at)) return 2 + tree(at + 2 + place * 8, 3);
    if (!bit(at + 1)) return 10 + tree(at + 130 + place * 8, 3);
    return 18 + tree(at + 258, 8);
  }
  function distance(long: number): number {
    const slot = tree(AT.slot + Math.min(long - 2, 3) * 64, 6);
    if (slot < 4) return slot;
    const bits = (slot >> 1) - 1;
    const base = (2 + (slot & 1)) * 2 ** bits;
    if (slot < 14) return base + backwards(AT.special + base - slot, bits);
    return base + plain(bits - 4) * 16 + backwards(AT.align, 4);
  }

  let state = 0;
  let done = 0;
  let [rep0, rep1, rep2, rep3] = [0, 0, 0, 0];
  while (done < size) {
    const place = done & places;
    if (!bit(AT.match + state * 16 + place)) {
      const before = done ? out[done - 1] : 0;
      const row = ((done & ((1 << lp) - 1)) << lc) + (before >> (8 - lc));
      const at = AT.literal + 0x300 * row;
      let node = 1;
      if (state >= 7) {
        let hint = out[done - rep0 - 1];
        while (node < 256) {
          const wanted = (hint >> 7) & 1;
          hint <<= 1;
          const one = bit(at + ((1 + wanted) << 8) + node);
          node = node * 2 + one;
          if (one !== wanted) break;
        }
      }
      while (node < 256) node = node * 2 + bit(at + node);
      out[done++] = node;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }
    let long = 1;
    if (!bit(AT.rep + state)) {
      [rep3, rep2, rep1] = [rep2, rep1, rep0];
      long = length(AT.matchLength, place);
      rep0 = distance(long);
      state = state < 7 ? 7 : 10;
    } else {
      let again = true;
      if (!bit(AT.repG0 + state)) again = bit(AT.rep0Long + state * 16 + place) === 1;
      else if (!bit(AT.repG1 + state)) [rep0, rep1] = [rep1, rep0];
      else if (!bit(AT.repG2 + state)) [rep0, rep1, rep2] = [rep2, rep0, rep1];
      else [rep0, rep1, rep2, rep3] = [rep3, rep0, rep1, rep2];
      if (again) long = length(AT.repLength, place);
      if (state < 7) state = again ? 8 : 9;
      else state = 11;
    }
    if (rep0 >= done) throw new Error("the packed file is damaged");
    const end = Math.min(done + long, size);
    for (; done < end; done++) out[done] = out[done - rep0 - 1];
  }
  return out;
}
