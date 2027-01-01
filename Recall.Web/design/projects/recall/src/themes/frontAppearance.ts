import { createContext, useContext } from "react";
import type { FrontLook } from "../frontLook.ts";
import { type Choices, screens } from "./layouts.ts";
import { isGround } from "./pageBackgrounds.ts";
import { THEMES } from "./themes.ts";

/** Resolves guest front-page appearance values; empty fields inherit theme defaults. */
export function frontAppearance(look: FrontLook, choices: Choices, own?: string | null) {
  const { design, background } = look;
  const inherited = !choices.room && isGround(design, own) ? own : undefined;
  const [kind, id] = background.split(":");
  const room = !kind ? choices.room : kind === "room" ? id : undefined;
  const ground = !kind ? inherited : kind === "night" ? id : undefined;
  return {
    ...look,
    room,
    ground,
    layout:
      look.layout ||
      screens.welcome.find((item) => item.id === choices.welcome)?.id ||
      THEMES[design].welcome,
    header: look.header || choices.header,
    phone: look.phone || choices.front || "screens",
    actions: look.actions || "signup",
  };
}

export const FrontContext = createContext<ReturnType<typeof frontAppearance> | null>(null);
export const useFrontAppearance = () => useContext(FrontContext);
