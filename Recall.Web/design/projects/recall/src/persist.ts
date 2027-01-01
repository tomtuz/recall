// Browser persistence helpers (localStorage) for preferences and drafts. Fails safely when storage
// is unavailable or full (private mode, blocked site data, large payloads).
import { inThemeFrame } from "./themeFrame.ts";

const PREFIX = "recall-lab:v1:";

export type StoredRead<T> =
  | { status: "missing" }
  | { status: "ok"; value: T }
  | { status: "error" };

/** Full localStorage key for a named Recall entry. */
export const storageKey = (name: string): string => PREFIX + name;

/** Reads a raw stored string while distinguishing missing keys from blocked reads. */
export function readRaw(name: string): StoredRead<string> {
  try {
    const raw = window.localStorage.getItem(PREFIX + name);
    if (raw === null) return { status: "missing" };
    return { status: "ok", value: raw };
  } catch {
    return { status: "error" };
  }
}

/** Writes a raw string under its name; null removes the entry. */
export function writeRaw(name: string, raw: string | null): boolean {
  if (inThemeFrame) return false;
  try {
    if (raw === null) window.localStorage.removeItem(PREFIX + name);
    else window.localStorage.setItem(PREFIX + name, raw);
    return true;
  } catch {
    return false;
  }
}

/** Reads a stored value while distinguishing missing keys from blocked/corrupt reads. */
export function readStored<T = unknown>(name: string): StoredRead<T> {
  const raw = readRaw(name);
  if (raw.status !== "ok") return raw;
  try {
    return { status: "ok", value: JSON.parse(raw.value) as T };
  } catch {
    return { status: "error" };
  }
}

export function recall<T = unknown>(name: string, fallback: T = null as T): T {
  const result = readStored<T>(name);
  return result.status === "ok" ? result.value : fallback;
}

/** Keeps a value under its name; null lets go of it. */
export function remember(name: string, value: unknown): boolean {
  if (inThemeFrame) return false;
  try {
    if (value == null) window.localStorage.removeItem(PREFIX + name);
    else window.localStorage.setItem(PREFIX + name, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** A short, stable fingerprint of a value (FNV-1a over its JSON), to notice changed sample data. */
export function fingerprint(value: unknown): string {
  const text = JSON.stringify(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(36);
}
