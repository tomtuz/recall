/** The DEV sample frame has its own document and lifetime. Keep its temporary choices there. */
export const inThemeFrame = Boolean(
  import.meta.env?.DEV &&
    typeof window !== "undefined" &&
    window.frameElement?.hasAttribute("data-theme-frame"),
);
