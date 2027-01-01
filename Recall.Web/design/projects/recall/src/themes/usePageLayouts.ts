import { useFrontLook } from "../frontPresets.ts";
import type { PageController } from "../RecallPage.tsx";
import { usePageAppearance } from "../themeAppearance.ts";
import { screens, type useLayoutState } from "./layouts.ts";

type Layouts = ReturnType<typeof useLayoutState>;

/** The layout and the settings of the page `raw` is about, a visitor's first page included. */
export default function usePageLayouts(controller: PageController, raw: Layouts) {
  const mixed = usePageAppearance(controller, raw);
  const defaults = useFrontLook(mixed.base);
  const saved =
    mixed.sample && "front" in mixed.sample
      ? mixed.sample.front
      : (mixed.appearance?.front ?? defaults);
  const layouts =
    mixed.slot === "welcome" && saved.layout
      ? {
          ...mixed,
          route: mixed.original,
          layout: screens.welcome.find((item) => item.id === saved.layout),
          header: mixed.choices.header,
        }
      : mixed;
  return { layouts, saved };
}
