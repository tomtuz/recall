import { chromium } from "@playwright/test";
import { randomUUID } from "node:crypto";

const origin = new URL(process.argv[2]).origin;
if (!/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(origin)) throw Error("Expected loopback");
let browser;
let stage = "launch";
const statuses = [];
try {
  browser = await chromium.launch({ timeout: 10000 });
  const context = await browser.newContext({ serviceWorkers: "block" });
  context.setDefaultTimeout(9000);
  const page = await context.newPage();
  stage = "register";
  await page.goto(origin);
  const button = (parent, name) => parent.getByRole("button", { name, exact: true });
  const banner = page.getByRole("banner");
  const account = button(banner, "Account: Tester");
  await button(page, "Sign up").first().click();
  const signup = page.getByRole("dialog", { name: "Create your account" });
  await signup.getByLabel("Name", { exact: true }).fill("Tester");
  await signup.getByLabel("Email", { exact: true }).fill(randomUUID() + "@example.test");
  await signup.getByLabel("Password", { exact: true }).fill(randomUUID());
  const [session] = await Promise.all([
    page.waitForResponse(r => r.url() === origin + "/api/v1/auth/refresh" && r.status() === 200),
    button(signup, "Create account").click(),
  ]);
  await account.waitFor();
  stage = "upload and compare decoded pixels";
  const path = await page.evaluate(async authorization => {
    async function pixels(url) {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    }

    let first;
    for (const kind of ["lossy", "lossless", "alpha", "display-p3"]) {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 24;
      const ctx = cv.getContext("2d", { colorSpace: kind === "display-p3" ? kind : "srgb" });
      ctx.fillStyle = kind === "alpha" ? "rgba(80,60,30,.5)" : "rgb(192,75,60)";
      ctx.fillRect(0, 0, 24, 24);
      const blob = kind === "lossless"
        ? new Blob([Uint8Array.from(atob("UklGRhwAAABXRUJQVlA4TA8AAAAvB8ABAAcQ0f/+ByKi/wEA"), c => c.charCodeAt(0))],
          { type: "image/webp" })
        : await new Promise(resolve => cv.toBlob(resolve, "image/webp", 0.85));
      const data = new Uint8Array(await blob.arrayBuffer());
      const types = [];
      for (let i = 12; i < data.length;) {
        types.push(String.fromCharCode(...data.slice(i, i + 4)));
        const n = new DataView(data.buffer).getUint32(i + 4, true);
        i += 8 + n + n % 2;
      }
      if (!types.includes({ lossy: "VP8 ", lossless: "VP8L", alpha: "ALPH", "display-p3": "ICCP" }[kind]))
        return "missing fixture " + kind;
      // Include a removable unknown chunk in every upload so the returned container has to differ.
      const body = new Uint8Array(data.length + 10);
      body.set(data);
      body.set([106, 117, 110, 107, 1, 0, 0, 0, 55, 0], data.length);
      new DataView(body.buffer).setUint32(4, body.length - 8, true);
      const upload = await fetch("/api/v1/media", {
        method: "POST", headers: { authorization, "Content-Type": "image/webp" }, body,
      });
      if (upload.status !== 201) return kind + " upload " + upload.status;
      const src = "/api/v1/" + (await upload.json()).src;
      const clean = new Uint8Array(await (await fetch(src)).arrayBuffer());
      if (clean.length !== data.length || data.some((n, i) => n !== clean[i])) return kind + " cleanup";
      const before = await pixels(URL.createObjectURL(blob));
      const after = await pixels(src);
      if (before.length !== after.length || before.some((n, i) => n !== after[i])) return kind + " mismatch";
      first ??= src;
    }
    return first;
  }, "Bearer " + (await session.json()).accessToken);
  if (!/^\/api\/v1\/media\/[a-f0-9]{12}\.webp$/.test(path)) {
    console.log(path);
    throw Error();
  }
  // Use fresh documents but one HTTP cache. Chromium exposes revalidated images as 200
  // to the page, so check the actual network status before the cached body is substituted.
  const url = origin + path + "?uploaded=true";
  for (const expected of [200, 304, 404]) {
    stage = "expect " + expected;
    if (expected === 404) {
      // Reusing a URL inside one live document can bypass the HTTP cache. Verify the app
      // itself replaces that document during logout, without a test-driven reload.
      stage = "sign out and discard the signed-in document";
      await account.click();
      await Promise.all([
        page.waitForResponse(r => r.url() === origin + "/api/v1/auth/logout" && r.status() === 204),
        page.waitForEvent("domcontentloaded"),
        page.getByRole("menuitem", { name: "Log out", exact: true }).click(),
      ]);
      await button(banner, "Log in").waitFor();
      stage = "expect 404";
    }
    const tab = await context.newPage();
    await tab.goto(origin + "/health");
    const network = await context.newCDPSession(tab);
    await network.send("Network.enable");
    const images = new Set();
    network.on("Network.requestWillBeSent", e => {
      if (e.request.url === url) images.add(e.requestId);
    });
    network.on("Network.responseReceivedExtraInfo", e => {
      if (images.has(e.requestId)) statuses.push(e.statusCode);
    });
    const decoded = await tab.evaluate(async url => {
      const image = new Image();
      image.src = url;
      return image.decode().then(() => true, () => false);
    }, url);
    await tab.close();
    if (decoded !== (expected !== 404) || statuses.at(-1) !== expected) throw Error();
  }
  stage = "reuse on the original page after logout";
  const [denied, decoded] = await Promise.all([
    page.waitForResponse(r => r.url() === origin + path),
    page.evaluate(async src => {
      const image = new Image();
      image.src = src;
      return image.decode().then(() => true, () => false);
    }, path),
  ]);
  if (decoded || denied.status() !== 404) throw Error();
  console.log("lossy, lossless, alpha, Display P3 matched", statuses.join(","));
} catch {
  console.log("Failed at", stage, "observed", statuses.join(","));
  process.exitCode = 1;
} finally {
  await browser?.close();
}
