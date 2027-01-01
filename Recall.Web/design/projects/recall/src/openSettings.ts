import { createContext } from "react";

/** Opens the settings window, for a part deep in a page (the foot under a studied card). */
export const OpenSettings = createContext<((section?: "card" | React.MouseEvent) => void) | null>(
  null,
);
