// The look controls of Painted Books (theme, palette, fonts, legacy motif, backdrop):
// a link that names one wins (#/recall?motif=fruit), then what this browser last chose, then
// the default. Every choice is remembered and written back into the address, minus defaults,
// so the address stays a link to what is on screen.
import { useEffect, useState } from "react";
import { BACKDROPS } from "./components/RecallBackdrop.tsx";
import { FONTS } from "./fonts.ts";
import { recall, remember } from "./persist.ts";
import softly from "./softly.ts";

interface Look {
  theme: string;
  palette: string;
  fonts: string;
  motif: string;
  backdrop: string;
  artStrength: number;
}
type LookKey = keyof Look;
type Fields = {
  [Key in LookKey]: { parse: (raw: unknown) => Look[Key] | null; initial: Look[Key] };
};
type Choose = (key: LookKey) => (value: unknown) => void;
/** key, label, options, and how it is shown when not as a list */
type Control = [LookKey, string, unknown, string?];

const PALETTES = ["books", "revitin", "agora"];
const MOTIFS = ["fruit", "seal"].map((value) => ({
  value,
  label: value[0].toUpperCase() + value.slice(1),
}));

const USUAL_FONTS = FONTS[0].value;
const oneOf = (values: string[]) => (raw: unknown) =>
  typeof raw === "string" && values.includes(raw) ? raw : null;
const percent = (raw: unknown) =>
  raw == null || raw === "" || !Number.isFinite(Number(raw))
    ? null
    : Math.max(0, Math.min(24, Math.round(Number(raw))));

const FIELDS: Fields = {
  theme: { parse: oneOf(["system", "light", "dark", "forest"]), initial: "dark" },
  palette: { parse: oneOf(PALETTES), initial: "books" },
  fonts: { parse: oneOf(FONTS.map((pair) => pair.value)), initial: USUAL_FONTS },
  motif: {
    parse: (raw) =>
      typeof raw === "string" && ["cameo", "vase", "gilt", "fresco"].includes(raw)
        ? "seal"
        : oneOf(MOTIFS.map((m) => m.value))(raw),
    initial: "seal",
  },
  backdrop: { parse: oneOf(BACKDROPS.map((scene) => scene.value)), initial: "none" },
  artStrength: { parse: percent, initial: 16 },
};

const KEYS = Object.keys(FIELDS) as LookKey[];

const linked = () => new URLSearchParams(window.location.hash.split("?")[1] ?? "");

export function readLook(): Look {
  const params = linked();
  // a new key: looks kept before the painted books design would hide it
  const { usualFonts, ...saved } = recall<Record<string, unknown> | null>("look-2", null) ?? {};
  // fonts kept while another pair was the usual one were mostly never chosen: take today's
  if (usualFonts !== USUAL_FONTS) delete saved.fonts;
  // other colours can no longer be chosen; only a link still shows them
  delete saved.palette;
  if (saved.theme === "forest") delete saved.theme;
  const read = <Key extends LookKey>(key: Key): Look[Key] => {
    const field = FIELDS[key];
    return field.parse(params.get(key)) ?? field.parse(saved[key]) ?? field.initial;
  };
  return {
    theme: read("theme"),
    palette: read("palette"),
    fonts: read("fonts"),
    motif: read("motif"),
    backdrop: read("backdrop"),
    artStrength: read("artStrength"),
  };
}

/** Writes `keys` of the look into the address, minus defaults. */
function record(look: Look, keys: LookKey[]) {
  const [path, query = ""] = window.location.hash.split("?");
  if (!path) return;
  const params = new URLSearchParams(query);
  for (const key of keys) {
    if (look[key] === FIELDS[key].initial) params.delete(key);
    else params.set(key, String(look[key]));
  }
  const next = params.size ? `${path}?${params}` : path;
  if (next !== window.location.hash) window.history.replaceState(window.history.state, "", next);
}

/** Every control of the look, for the review box and the settings window. */
export function lookSettings(look: Look, choose: Choose) {
  const all: (Control | false)[] = [
    ["fonts", "Fonts", FONTS],
    ["backdrop", "Backdrop", BACKDROPS],
    look.backdrop !== "none" && [
      "artStrength",
      `Backdrop strength ${look.artStrength}%`,
      { min: 0, max: 24 },
      "range",
    ],
  ];
  return all
    .filter((row): row is Control => Boolean(row))
    .map(([key, label, options, as]) => ({
      label,
      as,
      options,
      value: look[key],
      onChange: choose(key),
    }));
}

/** [look, choose]: choose('motif')('fruit') sets one control. fontsOnly: the page wears another
 *  theme, which takes only the letters; the rest is left as it was kept. */
export default function useLook(routeKey: string, fontsOnly = false, readOnly = false) {
  const [look, setLook] = useState(readLook);
  // biome-ignore lint/correctness/useExhaustiveDependencies: A route-key change intentionally re-reads linked look parameters from the live URL.
  useEffect(() => {
    // a link that names a look applies it even when Recall is already open
    const params = linked();
    setLook((current) => {
      let next = current;
      for (const key of KEYS) {
        const value = FIELDS[key].parse(params.get(key));
        if (value !== null && value !== next[key]) next = { ...next, [key]: value };
      }
      return next;
    });
  }, [routeKey]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: A route-key change intentionally records the current look against the latest URL.
  useEffect(() => {
    if (readOnly) return;
    const kept = fontsOnly ? { ...recall<object>("look-2"), fonts: look.fonts } : look;
    remember("look-2", { ...kept, usualFonts: USUAL_FONTS });
    record(look, fontsOnly ? ["fonts"] : KEYS);
  }, [look, routeKey, fontsOnly, readOnly]);
  const choose: Choose = (key) => (value) => {
    const change = () =>
      setLook((current) => ({ ...current, [key]: FIELDS[key].parse(value) ?? current[key] }));
    // dragging the strength slider repaints on every step: no fade there
    if (key === "artStrength") change();
    else softly(change);
  };
  return [look, choose] as const;
}
