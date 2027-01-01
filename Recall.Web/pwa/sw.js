// The build replaces this string with the exact shell inventory.
const { version, files } = "RECALL_INVENTORY";
const prefix = "recall-shell-";
const name = prefix + version;

async function install() {
  const cache = await caches.open(name);
  // One atomic batch. Integrity also catches a deployment racing this install.
  await cache.addAll(
    Object.entries(files).map(
      ([url, integrity]) =>
        new Request(url, {
          integrity,
          redirect: "error",
          cache: url.startsWith("/assets/") ? "default" : "no-cache",
        }),
    ),
  );
}
self.addEventListener("install", (event) => {
  // Let supporting browsers read the versioned cache without dispatching a JS
  // fetch event per chunk. Keep navigation, API and access checks out of this route.
  if (event.addRoutes) event.waitUntil(routeAssets(event).catch(() => {}));
  event.waitUntil(install());
});

async function routeAssets(event) {
  const paths = ["/assets/*.js", "/assets/*.css", "/assets/*.woff2", "/pwa.js"];
  await event.addRoutes(
    paths.map((pathname) => ({
      condition: {
        requestMethod: "GET",
        urlPattern: new URLPattern({ baseURL: location.origin, pathname, search: "" }),
      },
      source: { cacheName: name },
    })),
  );
}
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(prefix) && key !== name)
            .map((key) => caches.delete(key)),
        ),
      ),
  ),
);

const match = (path) => caches.match(path, { cacheName: name }).catch(() => null);

async function openPage(event) {
  const { request } = event;
  const shell = match("/");
  // Only an actual network failure allows offline use.
  let check;
  try {
    check = await fetch("/pwa.txt", { cache: "no-store", redirect: "manual" });
  } catch {
    return (await shell) || fetch(request);
  }
  if (check.status === 403 || check.status === 401) {
    await caches.delete(name).catch(() => false);
    return check;
  }
  const published = check.ok ? await check.text() : null;
  if (published === "remove") {
    await self.registration.unregister();
    for (const key of await caches.keys()) if (key.startsWith(prefix)) await caches.delete(key);
    return fetch(request, { cache: "no-store" });
  }
  if (published !== version) {
    event.waitUntil(self.registration.update().catch(() => {}));
    return fetch(request, { cache: "no-store" });
  }
  const hit = await shell;
  if (hit) return hit;
  event.waitUntil(install().catch(() => {}));
  return fetch(request);
}

// A card and its warm-up may ask together. Only share the pending request within one document.
const pictures = new Map();
function loadPicture({ clientId, request }) {
  const key = [clientId, request.mode, request.credentials, request.url].join(" ");
  const pending = pictures.get(key);
  if (pending) return pending.then((response) => response.clone());
  const load = fetch(request, { cache: "no-cache" });
  pictures.set(key, load);
  return load.finally(() => {
    if (pictures.get(key) === load) pictures.delete(key);
  });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (request.method !== "GET") {
    // Login, logout or a change to a course may change access, including in another tab.
    if (url.pathname.startsWith("/api/")) pictures.clear();
    return;
  }
  if (/^\/api(\/|$)/i.test(url.pathname)) {
    const picture = /^\/api\/v1\/media\/[a-f0-9]{12}\.webp$/.test(url.pathname);
    if (picture && event.clientId && request.destination === "image" && !request.headers.has("Range"))
      event.respondWith(loadPicture(event));
    else event.respondWith(fetch(request, { cache: picture ? "no-cache" : "no-store" }));
    return;
  }
  if (url.search || request.headers.has("Range")) return;
  if (request.mode === "navigate") {
    if (url.pathname === "/" || url.pathname === "/index.html") event.respondWith(openPage(event));
    return;
  }
  if (url.pathname !== "/" && Object.hasOwn(files, url.pathname))
    event.respondWith(match(url.pathname).then((hit) => hit || fetch(request)));
});
