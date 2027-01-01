import shared from "./tokens.module.css";
import books from "./tokens-books.module.css";
import charcoal from "./tokens-charcoal.module.css";
import olive from "./tokens-olive.module.css";

/** The class a page wears for the painted themes; `data-design` on it says which one.
 *  The app's build has no Charcoal colours (tools/app/ships.mjs). */
export const LOOK = [shared.look, charcoal.look, olive.look].filter(Boolean).join(" ");

/** The class for one theme. Painted Books keeps the colours its learner chose. */
export const lookClass = (design?: string) => (design === "books" ? books.look : LOOK);
