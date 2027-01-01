(() => {
  const marker = document.querySelector('meta[name="recall-build"]');
  if (!marker) return;
  const version = marker.content;
  const retry = "recall.pwa.retry";
  let pending = false;
  function recover() {
    if (!pending || !navigator.onLine) return;
    if (document.querySelector("#root main") && /[?&]view=study(?:[-&]|$)/.test(location.hash))
      return;
    try {
      if (sessionStorage.getItem(retry) === version) return;
      sessionStorage.setItem(retry, version);
    } catch {
      return;
    }
    location.reload();
  }
  async function missing() {
    try {
      const answer = await fetch("/pwa.txt", { cache: "no-store" });
      if (!answer.ok || (await answer.text()) === version) return;
      pending = true;
      recover();
    } catch {
      window.addEventListener("online", missing, { once: true });
    }
  }
  window.addEventListener(
    "error",
    (event) => {
      const target = event.target;
      if (
        target instanceof HTMLScriptElement ||
        (target instanceof HTMLLinkElement && target.rel === "stylesheet")
      )
        void missing();
    },
    true,
  );
  window.addEventListener("vite:preloadError", missing);
  window.addEventListener("hashchange", recover);
  window.addEventListener("online", recover);
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener(
    "load",
    () => {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    },
    { once: true },
  );
})();
