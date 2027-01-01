import { createContext } from "react";

/** Which theme the catalog shows a part in; the app has no catalog. */
export const ShownTheme = createContext<string | undefined>(undefined);
