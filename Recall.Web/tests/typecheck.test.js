// @vitest-environment node
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";

let folder;
afterEach(() => rmSync(folder, { recursive: true, force: true }));

// The real script beside a compiler of our own.
function check(compiler) {
  folder = mkdtempSync(path.join(tmpdir(), "types-"));
  mkdirSync(path.join(folder, "tools"));
  cpSync(path.resolve("tools/typecheck.mjs"), path.join(folder, "tools/typecheck.mjs"));
  if (compiler !== undefined) {
    const bin = path.join(folder, "node_modules/typescript/bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(path.join(bin, "tsc"), compiler);
  }
  const { status, stdout } = spawnSync(process.execPath, ["tools/typecheck.mjs"], {
    cwd: folder,
    encoding: "utf8",
  });
  return { status, stdout: stdout.trim() };
}

it.each([
  ["is missing", undefined, 2, ""],
  ["crashes", "throw new Error('planted')", 2, ""],
  ["is stopped", "process.kill(process.pid, 'SIGKILL')", 2, ""],
  ["finds nothing", "", 0, "types fit"],
  [
    "finds an error",
    "console.log('src/a.ts(1,1): error TS1: planted'); process.exitCode = 2",
    1,
    "2 type errors",
  ],
])("a compiler that %s", (_, compiler, status, stdout) => {
  expect(check(compiler)).toEqual({ status, stdout });
});
