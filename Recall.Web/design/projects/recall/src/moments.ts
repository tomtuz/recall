// Things that just happened (a card was rated, an account made), told to whoever listens:
// the mentor has a word for some of them (remarks.js).
type Hear = (kind: string, detail: Record<string, unknown>) => void;

const listeners = new Set<Hear>();

export function happened(kind: string, detail: Record<string, unknown> = {}) {
  for (const hear of listeners) hear(kind, detail);
}

export function onMoment(hear: Hear) {
  listeners.add(hear);
  return () => listeners.delete(hear);
}
