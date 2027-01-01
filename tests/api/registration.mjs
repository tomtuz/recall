import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { chromium, expect } from "@playwright/test";

const [, , url, email] = process.argv;
const origin = new URL(url).origin;
if (!/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(origin)) throw Error("Expected loopback");
const password = randomUUID();
const name = "Test Reader";
const pwa = process.env.RECALL_PWA === "on";
const actionMs = 6000;
const reloadMs = 15000;
const navigation = { waitUntil: "domcontentloaded", timeout: reloadMs };
let stage = "launch";
let browser;
let worker;
let fatal = false;
const checks = [];

// Keep passwords and auth responses out of Playwright diagnostics and CI logs.
try {
  browser = await chromium.launch({ timeout: 10000 });
  const context = await browser.newContext({ serviceWorkers: "allow", viewport: { width: 1280, height: 800 } });
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  worker = await observeWorker(page);
  page.setDefaultTimeout(actionMs);
  page.on("pageerror", () => { fatal = true; });
  page.on("crash", () => { fatal = true; });
  // The page must work under the server's own Content-Security-Policy.
  page.on("console", message => { if (message.text().includes("Content Security Policy")) fatal = true; });
  const banner = page.getByRole("banner");
  const button = (parent, name) => parent.getByRole("button", { name, exact: true });
  const account = button(banner, "Account: " + name);
  const guest = button(banner, "Log in");

  async function submit(action, status, click) {
    stage = action;
    const start = performance.now();
    const answered = (method, timeout) => page.waitForResponse(r =>
      r.url() === origin + "/api/v1/auth/" + method && r.request().method() === "POST", { timeout });
    // Both listeners must be armed before the click. The second covers the action plus a new document.
    const entering = status < 300 && (action === "register" || action === "login");
    const primary = answered(action, action === "refresh" ? reloadMs : actionMs).then(response => {
      console.log(action, response.status());
      if (response.status() !== status || fatal) throw Error();
      if (entering) stage = action + " session refresh";
      return response;
    });
    const session = entering ? answered("refresh", actionMs + reloadMs) : null;
    const [response, restored, navigationResponse] = await Promise.all([primary, session, click()]);
    if (fatal || (restored && restored.status() !== 200)) throw Error();
    const check = { action, status, ms: Math.round(performance.now() - start) };
    if (restored) check.sessionRefresh = restored.status();
    if (action === "refresh") {
      stage = "reload worker control";
      check.worker = navigationResponse.fromServiceWorker();
      const after = await worker.snapshot("after reload");
      check.controlled = !!after.controller;
      if (worker.stressed) check.history = worker.events.slice();
      if (check.worker !== pwa || check.controlled !== pwa ||
          (pwa && (after.controller?.script !== "/sw.js" || after.controller.state !== "activated"))) {
        console.log("reload", { pwa, worker: check.worker, controlled: check.controlled });
        throw Error();
      }
    }
    checks.push(check);
    if (status === 204 || status === 401) return;
    stage = action + " session response";
    const { user } = await (restored ?? response).json();
    if (!user?.id || user.email !== email || user.role !== "Contributor") throw Error();
    return user.id;
  }

  stage = "guest home";
  await page.goto(origin, navigation);
  stage = "check PWA build";
  if ((await page.locator('meta[name="recall-build"]').count() === 1) !== pwa) throw Error();
  if (pwa) {
    stage = "service worker activation";
    // waitForFunction treats an async predicate's Promise as truthy, even when it
    // resolves to false. Poll the resolved state before allowing the first navigation.
    await expect.poll(() => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const active = registration?.active;
      return active?.scriptURL === new URL("/sw.js", location.origin).href && active.state === "activated";
    }), { timeout: reloadMs }).toBe(true);
    await worker.snapshot("activated on first visit");
    worker.verifyStress();
  }
  stage = "guest sign up";
  await button(page, "Sign up").first().click();
  stage = "registration form";
  const signup = page.getByRole("dialog", { name: "Create your account" });
  await signup.getByLabel("Name", { exact: true }).fill(name);
  await signup.getByLabel("Email", { exact: true }).fill(email);
  await signup.getByLabel("Password", { exact: true }).fill(password);
  const id = await submit("register", 201, () => button(signup, "Create account").click());
  await account.waitFor();
  stage = "post-signup worker control";
  const signedUp = await worker.snapshot("signed up, before reload");
  if (!!signedUp.controller !== pwa) throw Error();
  const restored = await submit("refresh", 200, () => page.reload(navigation));
  stage = "restored account";
  if (restored !== id) throw Error();
  await account.click();
  await submit("logout", 204, () => page.getByRole("menuitem", { name: "Log out", exact: true }).click());
  await guest.waitFor();
  await page.reload(navigation);
  stage = "signed out after reload";
  await guest.waitFor();
  if (await account.isVisible()) throw Error();
  await guest.click();
  stage = "login form";
  const login = page.getByRole("dialog", { name: "Log in to Recall" });
  await login.getByLabel("Email", { exact: true }).fill(email);
  const field = login.getByLabel("Password", { exact: true });
  await field.fill(randomUUID());
  const signIn = () => button(login, "Log in").click();
  await submit("login", 401, signIn);
  await field.fill(password);
  // The page must leave the cursor in the password field, or the password lands beside the email.
  stage = "password typed again";
  if (await login.getByLabel("Email", { exact: true }).inputValue() !== email) throw Error();
  if (await submit("login", 200, signIn) !== id) throw Error();
  await account.waitFor();
  if (fatal) throw Error();
  writeFileSync("browser-result.json", JSON.stringify(checks), { flag: "wx" });
} catch (error) {
  if (worker) console.log("worker history", JSON.stringify(worker.events));
  console.log("Failed at", stage, fatal ? "page error" : error.name);
  process.exitCode = 1;
} finally {
  await browser?.close();
}

// Record the browser's worker transitions across document replacement. Never include request
// headers, query strings, page contents, credentials or worker error messages in test output.
async function observeWorker(page) {
  const cdp = await page.context().newCDPSession(page);
  const start = performance.now();
  const events = [];
  function record(event, fields = {}) {
    events.push({ ms: Math.round(performance.now() - start), event, ...fields });
    if (events.length > 40) events.shift();
  }
  const path = url => new URL(url).pathname;
  cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
    for (const r of registrations)
      record("registration", { id: r.registrationId, scope: path(r.scopeURL), deleted: r.isDeleted });
  });
  cdp.on("ServiceWorker.workerVersionUpdated", ({ versions }) => {
    for (const v of versions)
      record("version", { id: v.versionId, registration: v.registrationId, script: path(v.scriptURL),
        state: v.status, running: v.runningStatus, clients: v.controlledClients?.length });
  });
  cdp.on("ServiceWorker.workerErrorReported", () => record("worker error"));
  await cdp.send("ServiceWorker.enable");
  // Optional local regression fixture. Slow only a worker-owned precache fetch.
  const rate = Number(process.env.RECALL_REGISTRATION_CPU || 1);
  const slow = Number(process.env.RECALL_REGISTRATION_SLOW_INSTALL_MS || 0);
  let held = false;
  let released = false;
  if (rate > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  if (slow > 0) {
    await page.context().route("**/icon-192.png", async route => {
      if (!held && route.request().serviceWorker()) {
        held = true;
        record("holding install asset");
        await new Promise(resolve => setTimeout(resolve, slow));
        released = true;
        record("released install asset");
      }
      await route.fallback();
    });
  }
  page.on("load", () => record("load"));
  page.on("domcontentloaded", () => record("domcontentloaded"));
  page.on("response", r => {
    if (r.request().isNavigationRequest())
      record("navigation", { path: path(r.url()), status: r.status(), worker: r.fromServiceWorker() });
  });
  async function snapshot(event) {
    const state = await page.evaluate(async () => {
      const describe = worker => worker && { script: new URL(worker.scriptURL).pathname, state: worker.state };
      const workers = navigator.serviceWorker;
      const ready = document.readyState;
      const controller = describe(workers.controller);
      const registrations = (await workers.getRegistrations()).map(r => ({
        scope: new URL(r.scope).pathname, installing: describe(r.installing),
        waiting: describe(r.waiting), active: describe(r.active),
      }));
      return { ready, controller, registrations };
    });
    record(event, state);
    return state;
  }
  function verifyStress() {
    if (slow > 0 && !released) throw Error("Slow install fixture did not complete");
  }
  return { events, snapshot, verifyStress, stressed: rate > 1 || slow > 0 };
}
