// Item IDs excluded from the app build (injected by tools/app/ships.mjs from app-keeps.json).
// Any stored preference matching a removed ID falls back to the default choice.
export const REMOVED: readonly string[] = [];

type Kind = "icon" | "painting" | "ground" | "cut" | "card" | "template" | "mentor";
export const isKept = (kind: Kind, id: string): boolean => !REMOVED.includes(`${kind}:${id}`);

/** For a list something is picked from by number: the next kept one stands in a removed one's place,
 *  so nobody else's pick moves. */
export const inPlace = (kind: Kind, ids: string[]): string[] =>
  ids.flatMap((_, at) => {
    const kept = [...ids.slice(at), ...ids.slice(0, at)].find((id) => isKept(kind, id));
    return kept ? [kept] : [];
  });
