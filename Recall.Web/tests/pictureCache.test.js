import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";
import { resolveMedia } from "../src/media.ts";

it("leaves stored references intact but bypasses legacy immutable responses", () => {
  expect(resolveMedia("media/0123456789ab.webp")).toBe("/api/v1/media/0123456789ab.webp?v=2");
});

it("joins only pending image loads in the same document, and forgets them on logout", async () => {
  const events = {};
  const fetch = vi.fn(async () => new Response("image"));
  const location = new URL("https://example.test");
  runInNewContext(readFileSync(new URL("../pwa/sw.js", import.meta.url), "utf8"), {
    self: { addEventListener: (event, fn) => { events[event] = fn; } }, fetch, URL, location,
  });
  const get = (clientId = "one") => {
    const request = new Request(location.origin + "/api/v1/media/0123456789ab.webp?v=2");
    Object.defineProperty(request, "destination", { value: "image" });
    let response;
    events.fetch({ request, clientId, respondWith(pending) { response = pending; } });
    return response.then((r) => r.text());
  };
  const first = get();
  const second = get();
  expect(fetch).toHaveBeenCalledTimes(1);
  const other = get("two");
  expect(fetch).toHaveBeenCalledTimes(2);
  events.fetch({ request: new Request(location.origin + "/api/v1/auth/logout", { method: "POST" }) });
  expect(await Promise.all([first, second, other, get()])).toEqual(Array(4).fill("image"));
  expect(fetch).toHaveBeenCalledTimes(3);
  fetch.mockRejectedValueOnce(new Error("offline"));
  await expect(get()).rejects.toThrow("offline");
  expect(await get()).toBe("image");
  expect(fetch).toHaveBeenCalledTimes(5);
});

it("lets only picture GETs revalidate through HTTP without storing them in the shell", () => {
  const events = {};
  const fetch = vi.fn();
  const location = new URL("https://example.test");
  runInNewContext(readFileSync(new URL("../pwa/sw.js", import.meta.url), "utf8"), {
    self: { addEventListener: (event, fn) => { events[event] = fn; } }, fetch, URL, location,
  });
  const modes = ["/api/v1/media/0123456789ab.webp?v=2", "/api/v1/library"].map((path) => {
    const request = { url: location.origin + path, method: "GET" };
    events.fetch({ request, respondWith() {} });
    return fetch.mock.lastCall?.[1]?.cache;
  });
  expect(modes).toEqual(["no-cache", "no-store"]);
});
