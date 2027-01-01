import { type ComponentType, createElement, lazy, useState } from "react";

type PreloadableComponent<P = Record<string, unknown>> = ((
  props: P,
) => ReturnType<typeof createElement>) & {
  preload: () => Promise<{ default: ComponentType<P> }>;
  current: () => ComponentType<P> | null;
};

/** React.lazy that can also be loaded ahead. A lazy component that suspends shows its fallback,
 *  and React then holds the content back for up to 300 ms; once `preload()` has resolved, the
 *  component renders at once instead. `preload` resolves to the module; a failed load may retry. */
export default function preloadable<P extends object = Record<string, unknown>>(
  load: () => Promise<{ default: ComponentType<P> }>,
): PreloadableComponent<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<{ default: ComponentType<P> }> | null = null;
  const preload = () => {
    pending ??= load().then(
      (module) => {
        loaded = module.default;
        return module;
      },
      (error) => {
        pending = null;
        throw error;
      },
    );
    return pending;
  };
  const Lazy = lazy(preload);
  // One that was drawn as Lazy stays Lazy: another type is a new component to React, which would
  // throw away what is typed and open in the part the next time it is drawn.
  const Preloadable: PreloadableComponent<P> = (props) => {
    const [Part] = useState(() => (loaded ?? Lazy) as ComponentType<P>);
    return createElement(Part, props);
  };
  Preloadable.preload = preload;
  Preloadable.current = () => loaded;
  return Preloadable;
}
