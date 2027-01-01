import { createContext } from "react";

/** Inside a provider set to true, every Dialog draws in place, open but not modal: the
 *  gallery shows a dialog in both themes without taking the page or the focus. */
export const DialogInline = createContext(false);
