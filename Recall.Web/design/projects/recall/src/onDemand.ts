import type { ComponentType } from "react";
import preloadable from "../../../apps/studio/src/app/preloadable.ts";

const PAUSES = [400, 1600];

/** A part that did not arrive, however often it was asked for. PartGuard shows it. */
export class MissingPart extends Error {
  shown = false;
  again: () => Promise<unknown>;
  constructor(again: () => Promise<unknown>, cause: unknown) {
    super(String((cause as Error)?.message ?? cause), { cause });
    this.again = again;
  }
}

/** A style that was lost still has a sheet in Chrome, one nobody may read. */
function arrived(link: HTMLLinkElement) {
  try {
    return Boolean(link.sheet?.cssRules);
  } catch {
    return false;
  }
}

/** Vite asks for the styles of a part only once, and the page's own hints before it, so a part can
 *  arrive without them: a style that has ended (it has a timing) and is not there is fetched here. */
function missingStyles() {
  const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
  const there = new Set(links.filter(arrived).map((link) => link.href));
  return Promise.all(
    links
      .filter((link) => !there.has(link.href) && performance.getEntriesByName(link.href).length > 0)
      .map(
        (link) =>
          new Promise((ready, lost) => {
            const again = link.cloneNode() as HTMLLinkElement;
            again.onload = ready;
            again.onerror = () => lost(new Error(`Unable to load ${link.href}`));
            link.after(again);
            there.add(link.href);
          }),
      ),
  );
}

/** Files that Vite's hints (modulepreload) asked for in vain. */
const failed = new Set<string>();
globalThis.document?.addEventListener(
  "error",
  ({ target }) => {
    const { rel, href } = target as HTMLLinkElement;
    if (rel === "modulepreload") failed.add(href);
  },
  true, // such an event does not bubble
);

/** Safari keeps the failure of a hinted file, even over a reload, until the same address is fetched
 *  plainly (webkit.org/b/270357). */
const forgetFailures = () =>
  Promise.all(
    [...failed].map((href) =>
      fetch(href).then(
        (reply) => reply.ok && failed.delete(href),
        () => false,
      ),
    ),
  );

/** Fetches a file, and asks twice more when that fails: one lost request must not cost the reader
 *  the page. */
export async function insist<T>(load: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      const part = await load();
      await missingStyles();
      return part;
    } catch (error) {
      if (i === PAUSES.length) throw error;
      await new Promise((ready) => setTimeout(ready, PAUSES[i]));
      await forgetFailures();
    }
  }
}

/** A part of Recall that is fetched when it is drawn, or ahead with `preload()`. */
export default function onDemand<P extends object = Record<string, unknown>>(
  load: () => Promise<{ default: ComponentType<P> }>,
) {
  const part: ReturnType<typeof preloadable<P>> = preloadable<P>(() =>
    insist(load).catch((error) => {
      throw new MissingPart(part.preload, error);
    }),
  );
  return part;
}
