/** Allocates `count` unused positive safe integer IDs starting at `from`.
 *  Falls back to `maxUsed + 1` on invalid or overflowing counters; throws if exhausted. */
export function nextIds(items: { id: number }[], from: number, count: number): [number[], number] {
  const used = new Set(items.map((item) => item.id));
  const maxUsed = items.reduce(
    (max, item) => (Number.isSafeInteger(item.id) && item.id > max ? item.id : max),
    0,
  );
  const total = Number.isSafeInteger(count) && count > 0 ? count : 0;
  let next = Number.isSafeInteger(from) && from >= 1 ? from : maxUsed + 1;
  const ids: number[] = [];
  while (ids.length < total) {
    if (!Number.isSafeInteger(next) || next < 1) {
      next = maxUsed + 1;
      if (!Number.isSafeInteger(next)) throw new RangeError("No safe IDs remaining");
      continue;
    }
    if (!used.has(next)) ids.push(next);
    next = Number.isSafeInteger(next + 1) ? next + 1 : maxUsed + 1;
  }
  return [ids, next];
}
