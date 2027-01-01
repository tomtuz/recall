import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const cache = join(root, ".cache");
mkdirSync(cache, { recursive: true });
const work = mkdtempSync(join(cache, "registration-"));
const pwa = process.env.RECALL_PWA === "on";
const prebuilt = process.argv.includes("--prebuilt");
try {
  if (prebuilt) {
    symlinkSync(join(cache, pwa ? "ci-on" : "ci-off", "wwwroot"), join(work, "wwwroot"), "junction");
  } else execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--outDir", join(work, "wwwroot")], {
    cwd: join(root, "Recall.Web"), windowsHide: true, stdio: "inherit",
    env: { ...process.env, VITE_API_BASE_URL: "/api/v1" },
  });
  const selection = process.argv.includes("--browser-only") ? "RegistrationTests.Browser_" : "RegistrationTests.";
  const filter = process.argv.includes("--all") ? [] : ["--filter", "FullyQualifiedName~." + selection];
  const target = prebuilt
    ? [join(cache, "ci-server/bin/Recall.Api.Tests/release/Recall.Api.Tests.dll")]
    : ["Recall.Api.Tests", "--configuration", "Release", "--nologo", "--artifacts-path", join(work, "artifacts"),
       "--disable-build-servers", "-p:RecallTestSeed=true"];
  const timings = process.env.RECALL_CI_TIMINGS;
  const report = timings ? ["--logger", "trx;LogFileName=server.trx", "--results-directory", timings] : [];
  execFileSync("dotnet", ["test", ...target, ...filter, ...report, "--", "RunConfiguration.TreatNoTestsAsError=true"], {
    cwd: root, windowsHide: true, stdio: "inherit",
    // Both test hosts can start together. Keep even the default Kestrel binding on an ephemeral port.
    env: { ...process.env, ASPNETCORE_URLS: "http://127.0.0.1:0", RECALL_REGISTRATION_ROOT: work },
  });
  // An xUnit skip is a successful test run. Require evidence from this browser process.
  const checks = JSON.parse(readFileSync(join(work, "browser-result.json"), "utf8"));
  const reload = checks.find(check => check.action === "refresh");
  if (reload?.worker !== pwa || reload?.controlled !== pwa)
    throw Error("Missing or incorrect service worker evidence for the requested build");
  console.log("Chromium registration, PWA", pwa ? "on" : "off", checks);
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
