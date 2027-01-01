import { createContext, useContext } from "react";
import { whoIsHere } from "./appHealth.ts";
import { validSide } from "./cardSize.ts";
import { extractCardTune } from "./components/studyLook.ts";
import type { PageController } from "./RecallPage.tsx";
import { pageNow } from "./reviewPages.ts";
import {
  isThemePage,
  type ResolvedThemeSettings,
  type ThemePage,
  themeColorVars,
  useThemeSettings,
} from "./themeSettings.ts";
import { resolvedLayout, type useLayoutState } from "./themes/layouts.ts";

type Layouts = ReturnType<typeof useLayoutState>;

// Only the transition into or out of a summary changes the page's appearance settings.
export const StudyFinished = createContext(false);

/** A borrowed page or light Books may have a different scheme from the base design. */
export function pageColorVars(settings: ResolvedThemeSettings | undefined, scheme: string) {
  if (!settings || !Object.keys(settings.colors).length) return undefined;
  const dark =
    scheme === "dark" ||
    scheme === "forest" ||
    (scheme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  return themeColorVars(settings.colors, dark);
}

/** Match Review's keys, including the three states outside its page selector. */
export function appearancePage(
  { app, dialog }: PageController,
  layouts: Layouts,
  finished: boolean,
): ThemePage | null {
  const { original, sample } = layouts;
  if (sample && "settings" in sample) return sample.settings.page;
  if (original.view === "topics") return "topics";
  if (original.view === "add" && original.card) return "edit-card";
  if (original.view === "study" && finished) return "summary";
  const page = pageNow(app, original, dialog);
  return isThemePage(page) ? page : null;
}

/** Page defaults and playground edits enter the same layout resolver before the page is chosen. */
export function usePageAppearance(controller: PageController, mixed: Layouts): Layouts {
  const finished = useContext(StudyFinished);
  const page = appearancePage(controller, mixed, finished);
  const saved = useThemeSettings(
    mixed.base,
    page ?? "welcome",
    mixed.choices,
    mixed.original.looks,
  );
  const sample = mixed.sample;
  const appearance =
    sample && "settings" in sample
      ? sample.settings
      : page && !sample && (saved?.hasOverrides || mixed.base === "night" || mixed.base === "day")
        ? saved
        : undefined;
  if (!appearance) return mixed;

  const { choices, study, face } = appearance;
  const studying = mixed.original.view === "study";
  const selected = studying
    ? { ...choices, face: face === "original" ? undefined : face }
    : choices;
  const active = resolvedLayout(mixed.original, Boolean(whoIsHere(controller.app).user), selected);
  const studyPreview = studying
    ? {
        choices: selected,
        tune: extractCardTune(study),
        size: { w: validSide(study.width, "w"), h: validSide(study.height, "h") },
      }
    : undefined;
  return { ...mixed, ...active, choices: selected, appearance, studyPreview };
}
