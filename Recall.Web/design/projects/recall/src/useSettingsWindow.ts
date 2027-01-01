import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { fetchAhead, LookDialog } from "./lazyScreens.ts";
import { samePage } from "./route.ts";
import { holdSettingsPictures } from "./settingsPictures.ts";
import type { GroundPage } from "./themes/pageBackgrounds.ts";

const LONGEST_MS = 700; // a slow line holds the window up only this long
/** Load the controls at idle. Leave the pictures alone until the reader asks for Settings. */
export default function useSettingsWindow(design: string, page?: GroundPage) {
  const [settings, setSettings] = useState<false | true | "card">(false);
  const worn = useRef({ design, page });
  useEffect(() => {
    worn.current = { design, page };
  }, [design, page]);
  useEffect(() => fetchAhead(() => LookDialog.preload()), []);
  const prepareSettings = useCallback(() => {
    const { design, page } = worn.current;
    return Promise.all([LookDialog.preload(), holdSettingsPictures(design, page)]).catch(() => {});
  }, []);
  const openSettings = useCallback(
    async (section?: unknown) => {
      if (section === "card") {
        setSettings(section);
        return;
      }
      const current = worn.current;
      const ready = prepareSettings();
      let timer = 0;
      const enough = new Promise((go) => {
        timer = window.setTimeout(go, LONGEST_MS);
      });
      await Promise.race([ready, enough]);
      window.clearTimeout(timer);
      if (worn.current !== current) return;
      startTransition(() => setSettings(true));
    },
    [prepareSettings],
  );
  const closeSettings = useCallback(() => setSettings(false), []);
  const showing = Boolean(settings);
  useEffect(() => {
    if (!showing || !matchMedia("(max-width: 40rem), (max-height: 30rem)").matches) return;
    // Some phone shells navigate history directly instead of sending dialog.cancel.
    let url = location.href;
    const marker = performance.now();
    history.pushState({ ...history.state, recallSettings: marker }, "", url);
    const here = () => history.state?.recallSettings === marker;
    const follow = () => {
      if (here()) url = location.href;
    };
    // the step under the window still names the looks from before it opened
    const keepLooks = () => {
      if (location.href !== url && samePage(location.href, url))
        history.replaceState(history.state, "", url);
    };
    const back = () => {
      if (here()) return;
      keepLooks();
      closeSettings();
    };
    window.addEventListener("hashchange", follow);
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("hashchange", follow);
      window.removeEventListener("popstate", back);
      if (!here()) return;
      url = location.href;
      window.addEventListener("popstate", keepLooks, { once: true });
      history.back();
    };
  }, [showing, closeSettings]);
  return { settings, openSettings, closeSettings, prepareSettings };
}
