// Served by MoveCardBrowserTests with a fresh PostgreSQL cluster and a local release build.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";

const origin = new URL(process.argv[2]).origin;
if (!/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(origin)) throw Error("Expected loopback");
const browser = await chromium.launch({ timeout: 12000 });
let stage = "register";
try {
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, serviceWorkers: "block",
  });
  context.setDefaultTimeout(10000);
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const api = origin + "/api/v1/";
  const registered = await context.request.post(api + "auth/register", {
    data: { email: randomUUID() + "@example.test", password: randomUUID(), displayName: "Reader" },
  });
  assert.equal(registered.status(), 201);
  const auth = await registered.json();
  const headers = { Authorization: "Bearer " + auth.accessToken };
  const create = async (path, data) => {
    const response = await context.request.post(api + path, { data, headers });
    assert.equal(response.status(), 201);
    return response.json();
  };
  stage = "course and topics";
  const course = await create("courses", { title: "Test deck" });
  const topic = title => create(`courses/${course.id}/topics`, { title });
  const start = await topic("Starting topic");
  for (let n = 1; n <= 20; n++)
    await topic(("Chapter " + n + " " + "Long topic title ".repeat(12)).slice(0, 199).trimEnd());
  const target = await topic("Last topic");
  const card = await create(`topics/${start.id}/cards`, { question: "Test question", answer: "Original answer" });
  const path = api + "cards/" + card.id;
  const page = await context.newPage();
  await page.goto(origin + "/health");
  await page.evaluate(({ id, csrf }) => {
    localStorage.setItem("recall.csrf", csrf);
    localStorage.setItem("recall.account.now", String(id));
  }, { id: auth.user.id, csrf: auth.csrfToken });
  const deck = origin + "/#/recall?view=course&course=" + course.id;
  const study = await context.newPage();
  stage = "open study";
  await study.goto(origin + "/#/recall?view=study&course=" + course.id);
  await study.getByText(card.question, { exact: true }).filter({ visible: true }).first().waitFor();
  await study.keyboard.press("Space");
  await study.getByText(card.answer, { exact: true }).filter({ visible: true }).first().waitFor();
  stage = "phone deck";
  await page.goto(deck);
  const row = page.locator(`[data-line="${card.id}"]`);
  const menuName = "Card actions: " + card.question;
  const open = () => row.getByRole("button", { name: menuName }).click();
  const menu = page.getByRole("menu", { name: menuName });
  stage = "open phone card menu";
  await open();
  stage = "phone menu visible";
  await menu.waitFor();
  stage = "phone menu destinations";
  const entries = menu.getByRole("menuitem", { name: /^Move to / });
  assert.equal(await entries.count(), 21);
  const last = menu.getByRole("menuitem", { name: "Move to Last topic", exact: true });
  stage = "scroll to last topic";
  await last.scrollIntoViewIfNeeded();
  const bounds = await menu.evaluate(el => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: innerWidth, height: innerHeight,
      overflow: el.scrollWidth - el.clientWidth, scrolled: el.scrollTop, hidden: el.scrollHeight - el.clientHeight };
  });
  console.log("phone menu", JSON.stringify(bounds));
  assert.ok(bounds.left >= -1 && bounds.top >= -1 && bounds.right <= bounds.width + 1 &&
    bounds.bottom <= bounds.height + 1 && bounds.overflow <= 1 && bounds.scrolled > 0);
  const patches = [];
  page.on("request", r => {
    if (r.method() === "PATCH" && r.url() === path) patches.push(r.postDataJSON());
  });
  const patch = async (click, status) => {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === path && r.request().method() === "PATCH"), click(),
    ]);
    assert.equal(response.status(), status);
  };
  const counts = async (a, b) => {
    const response = await context.request.get(api + "courses/" + course.id + "/overview", { headers });
    const overview = await response.json();
    assert.equal(overview.cardCount, 1);
    assert.equal(overview.topics.find(t => t.id === start.id).cardCount, a);
    assert.equal(overview.topics.find(t => t.id === target.id).cardCount, b);
    await expect(row).toHaveCount(1);
  };
  stage = "move from menu";
  await patch(() => last.tap(), 200);
  stage = "new topic in list";
  await expect(row).toContainText(target.title);
  assert.deepEqual(patches, [{ topicId: target.id, fromTopicId: start.id }]);
  await counts(0, 1);

  stage = "study remains open on the same revealed card";
  const [library] = await Promise.all([
    study.waitForResponse(r => r.url() === api + "library" && r.ok()),
    study.evaluate(() => window.dispatchEvent(new Event("online"))),
  ]);
  const next = await library.json();
  assert.equal(next.cards.find(c => c.id === card.id).topicId, target.id);
  await expect(study.getByText(card.answer, { exact: true }).filter({ visible: true }).first()).toBeVisible();
  stage = "rate after move";
  const [rated] = await Promise.all([
    study.waitForResponse(r => r.url() === path + "/review"), study.keyboard.press("3"),
  ]);
  const result = await rated.json();
  assert.equal(result.card.id, card.id);
  assert.equal(result.card.reps, 1);

  stage = "editor moves and edits together";
  await page.setViewportSize({ width: 1280, height: 800 });
  await row.getByRole("link").click();
  stage = "editor topic picker";
  await page.getByRole("button", { name: "Topic", exact: true }).click();
  await page.getByRole("menu", { name: "Topic", exact: true }).getByText(start.title, { exact: true }).click();
  await page.locator("main [contenteditable=true]").nth(1).fill("New answer");
  stage = "editor save";
  await patch(() => page.getByRole("button", { name: "Save", exact: true }).click(), 200);
  await expect(row).toContainText(start.title);
  assert.equal(patches.length, 2);
  assert.equal(patches[1].topicId, start.id);
  assert.equal(patches[1].fromTopicId, target.id);
  assert.equal(patches[1].answer, "New answer");
  await counts(1, 0);
  const saved = await (await context.request.get(path, { headers })).json();
  assert.equal(saved.reps, 1);
  assert.equal(saved.answer, "New answer");

  stage = "destination disappears while the menu is open";
  await open();
  const removed = await context.request.delete(api + "topics/" + target.id, { headers });
  assert.equal(removed.status(), 204);
  await patch(() => last.click(), 404);
  await expect(page.getByText("The card or topic is no longer available.", { exact: true }).first()).toBeVisible();
  await expect(row).toContainText(start.title);
  assert.deepEqual(await (await context.request.get(path, { headers })).json(), saved);
  console.log("PASS menu, editor, counts, open study, deleted destination");
} catch (error) {
  console.log("Failed at", stage, error.name);
  if (error.name === "TimeoutError")
    console.log(error.message.split("\n").filter(line => /waiting for|intercepts pointer|not visible|not stable/.test(line) &&
      !/http|Bearer|@|password|token/i.test(line)).slice(0, 3).map(line => line.slice(0, 160)));
  for (const tab of browser.contexts()[0]?.pages() ?? []) {
    console.log("rendered", await tab.evaluate(() => ({
      dialogs: document.querySelectorAll("dialog[open]").length,
      cards: document.querySelectorAll("[data-line]").length,
      menus: [...document.querySelectorAll('[aria-haspopup="menu"]')].map(e => e.getAttribute("aria-label"))
        .filter(name => /^(Card actions:|Topic|Sort:)/.test(name ?? "")),
    })).catch(() => null));
  }
  process.exitCode = 1;
} finally {
  await browser.close();
}
