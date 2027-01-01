// Shortcuts are written once as "Mod+Shift+8" and read three ways: matched against a key press,
// shown on a button, listed in the shortcuts window.

type KeyLikeEvent = {
  isComposing?: boolean;
  getModifierState?(key: string): boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  code?: string;
  key?: string;
};

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** AltGr types a letter or sign on many layouts (Lithuanian digits, for one) and Windows reports
 *  it as Ctrl+Alt: such a press is writing, never a shortcut. */
export const isTyping = (event: KeyLikeEvent) =>
  event.isComposing || Boolean(event.getModifierState?.("AltGraph"));

const NAMED: Record<string, string> = {
  Slash: "/",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
};

/** The shortcut a key press spells, or "" when it is not one. Digits and Alt+letters go by the
 *  place of the key: with Shift or on a Lithuanian keyboard the 8 key does not write an 8. */
export function comboOf(event: KeyLikeEvent): string {
  if (isTyping(event)) return "";
  const mod = isMac ? event.metaKey : event.ctrlKey;
  if (!mod && !event.altKey) return "";
  const code = event.code ?? "";
  const digit = /^Digit(\d)$/.exec(code)?.[1];
  const place = /^Key([A-Z])$/.exec(code)?.[1];
  const letter = event.key && /^[a-z]$/i.test(event.key) ? event.key.toUpperCase() : null;
  const name = NAMED[code] ?? digit ?? (event.altKey ? place : (letter ?? place)) ?? event.key;
  const parts = [mod && "Mod", event.altKey && "Alt", event.shiftKey && "Shift", name];
  return parts.filter(Boolean).join("+");
}

const SIGNS: Record<string, string> = { Up: "↑", Down: "↓", Left: "←", Right: "→" };
const MAC: Record<string, string> = { Mod: "⌘", Alt: "⌥", Shift: "⇧" };
/** The keys of a shortcut as they stand on this computer's keyboard: ["Ctrl", "Shift", "8"]. */
export const keysOf = (combo: string): string[] =>
  combo.split("+").map((k) => SIGNS[k] ?? (isMac ? MAC[k] : k === "Mod" ? "Ctrl" : null) ?? k);
export const keyText = (combo: string): string =>
  combo ? keysOf(combo).join(isMac ? "" : "+") : "";
