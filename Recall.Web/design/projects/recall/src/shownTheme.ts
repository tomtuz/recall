import { createContext } from "react";

/** The theme the gallery shows a part in: books, one of the painted themes, or none chosen. */
export const ShownTheme = createContext<string | undefined>(undefined);
