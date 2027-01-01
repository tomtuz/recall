import { beforeEach, vi } from "vitest";

/** In-memory Storage: only what the app calls. */
export function memoryStorage() {
  const storage = {
    getItem: (key) => storage[key] ?? null,
    setItem: (key, value) => { storage[key] = String(value); },
    removeItem: (key) => { delete storage[key]; },
  };
  return storage;
}

// jsdom draws nothing: it has no clock of animations and no running ones (the design's Opening.tsx asks).
if (globalThis.document && !document.timeline) {
  Object.defineProperty(document, "timeline", { value: { currentTime: 0 } });
  Element.prototype.getAnimations ??= () => [];
}

// Every test starts with an empty browser storage.
beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});
