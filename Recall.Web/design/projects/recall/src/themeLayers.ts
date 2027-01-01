import type { ThemePage, ThemePatch, ThemeScope } from "./themePreferences.ts";
import {
  type GroundPage,
  groundLeft,
  groundOf,
  isGround,
  keptGrounds,
} from "./themes/pageBackgrounds.ts";
import { projectFile as config } from "./themes/projectThemes.ts";

export type ThemeFile = {
  version: number;
  themes: Record<string, { theme: ThemePatch; pages: Partial<Record<ThemePage, ThemePatch>> }>;
};
export const projectThemes: ThemeFile = config;
export type LayerId =
  | "sharedTheme"
  | "sharedPage"
  | "theme"
  | "page"
  | "settings"
  | "mix"
  | "front"
  | "card"
  | "link"
  | "draft";
export type LayerView = {
  sharedTheme?: ThemePatch;
  sharedPage?: ThemePatch;
  hidden?: Partial<Record<LayerId, boolean>>;
  looks?: Record<string, string | undefined>;
  personal?: string;
};

export function groundForPage(page: ThemePage): GroundPage {
  switch (page) {
    case "welcome":
    case "log-in":
    case "sign-up":
      return "front";
    case "dashboard":
      return "today";
    case "study":
    case "summary":
      return "study";
    case "new-card":
    case "edit-card":
      return "editor";
    case "profile":
    case "security":
      return "account";
    case "stats":
      return "stats";
    default:
      return "library";
  }
}

/** Read the original Settings entry in place. A saved Usual is different from no preference. */
export function personalGround(design: string, page: ThemePage) {
  const place = groundForPage(page);
  const kept = keptGrounds();
  return kept[design]?.[place] === "default" ? "default" : groundOf(design, place, kept);
}

export function chosenGround(design: string, page: ThemePage, view: LayerView) {
  const linked = groundLeft(design, view.looks?.nightBg);
  if (!view.hidden?.link && isGround(design, linked)) return linked;
  if (view.hidden?.settings) return;
  return view.personal ?? personalGround(design, page);
}

export type FieldChange = { path: string; value?: string | number | null };
export function fields(patch: ThemePatch) {
  return Object.entries(patch).flatMap(([name, value]) =>
    typeof value === "string" ? [name] : Object.keys(value ?? {}).map((k) => `${name}.${k}`),
  );
}

type Group = Record<string, unknown>;

export function valueAt(patch: ThemePatch, path: string): FieldChange["value"] {
  const [name, field] = path.split(".");
  const values = patch as Record<string, FieldChange["value"]>;
  return field
    ? (patch as Record<string, Record<string, FieldChange["value"]> | undefined>)[name]?.[field]
    : values[name];
}

export function changesTo(before: ThemePatch, after: ThemePatch): FieldChange[] {
  return [...new Set([...fields(before), ...fields(after)])]
    .filter((path) => valueAt(before, path) !== valueAt(after, path))
    .map((path) => ({ path, value: valueAt(after, path) }));
}

/** Diffs come from validated patches. Rebase only the leaves actually changed by this editor. */
export function applyChanges<T extends ThemePatch>(input: T, changes: FieldChange[]): T {
  const next: T = structuredClone(input);
  const values = next as Group;
  for (const { path, value } of changes) {
    const [group, prop] = path.split(".");
    const key = prop || group;
    if (prop) values[group] ??= {};
    const owner = prop ? (values[group] as Group) : values;
    if (value === undefined) delete owner[key];
    else owner[key] = value;
    if (prop && !Object.keys(owner).length) delete values[group];
  }
  return next;
}

export function filePatch(file: ThemeFile, design: string, scope: ThemeScope): ThemePatch {
  const theme = file.themes[design];
  return (scope === "theme" ? theme?.theme : theme?.pages[scope]) ?? {};
}
