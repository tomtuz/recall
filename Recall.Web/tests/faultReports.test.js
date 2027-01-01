// The choice to share diagnostics, switched faster than the server answers, and a report that is not sent.
import { beforeEach, expect, it, vi } from "vitest";

const recorder = vi.hoisted(() => ({ made: undefined }));
vi.mock("../src/visit/faults.js", () => ({
  start: (_release, _files, _state, post) => ({
    step() {}, page() {}, request() {}, enable: async () => {}, disable() {},
    preview: async () => ({ body: "{}", send: () => recorder.made?.(post) }),
  }),
}));

let reports;
let calls;
beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal("location", { origin: "http://x", hash: "" });
  vi.stubGlobal("document", { querySelector: () => null });
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("fetch", async () => ({ ok: true }));
  calls = [];
  reports = await import("../src/faultReports.ts");
  reports.startFaultReports();
  reports.connect({
    token: () => "t",
    keep: (share) => new Promise((done) => calls.push([share, done])),
  });
});
const settle = () => new Promise((done) => setTimeout(done));

it("stays off when it is switched off before the server answered the on", async () => {
  reports.followChoice(1, false);
  const choice = reports.reportsFor(1, async () => {});
  const on = choice.enable();
  await settle();
  choice.disable();
  await settle();
  expect(calls.map(([share]) => share)).toEqual([true]); // the off waits for its turn
  calls[0][1]();
  await on;
  await settle();
  expect(choice.sharing).toBe(false);
  expect(calls.map(([share]) => share)).toEqual([true, false]);
  calls[1][1]();
  await settle();
  expect(localStorage.getItem("recall.share-off")).toBeNull();
});

it("switches nothing on for the next account", async () => {
  reports.followChoice(1, false);
  const on = reports.reportsFor(1, async () => {}).enable();
  await settle();
  reports.followChoice(2, false);
  calls[0][1]();
  await on;
  expect(reports.reportsFor(2, async () => {}).sharing).toBe(false);
});

it("keeps nothing for a guest", async () => {
  reports.reportsFor(null, async () => {}).disable();
  await settle();
  expect(localStorage.getItem("recall.share-off")).toBeNull();
  expect(calls).toEqual([]);
});

it("says that a report was not sent when the recorder held it back", async () => {
  const guest = reports.reportsFor(null, async () => {});
  recorder.made = (post) => void post("/api/visit-fault", {});
  await (await guest.preview("")).send();
  recorder.made = undefined; // too large, or taken back
  await expect((await guest.preview("")).send()).rejects.toThrow("not sent");
});
