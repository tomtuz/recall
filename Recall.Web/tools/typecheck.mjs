// Type check of the app and the design as one program, twice: as strict as the design is written, where
// nothing may be wrong; and strict, where the app's own files (src/, left-out/) may have no error.
import { spawnSync } from "node:child_process";
import path from "node:path";

const web = path.resolve(import.meta.dirname, "..");
const tsc = path.join(web, "node_modules/typescript/bin/tsc");
// each way keeps what it found, so the next run looks only at what changed
const run = (name, ...args) => {
  const kept = path.join(web, `node_modules/.cache/types-${name}.tsbuildinfo`);
  const base = ["-p", web, "--pretty", "false", "--incremental", "--tsBuildInfoFile", kept];
  const { stdout, stderr, error, signal, status } = spawnSync(
    process.execPath,
    [tsc, ...base, ...args],
    {
      encoding: "utf8",
      maxBuffer: 1 << 28,
      windowsHide: true,
    },
  );
  const found = (stdout ?? "").split(/\r?\n(?=\S)/).filter((line) => line.includes("error TS"));
  // a compiler that is missing, crashed or was stopped has found nothing, which is not "types fit"
  if (error || signal || (status !== 0 && !found.length)) {
    console.error(`the type check itself failed (${error?.message ?? signal ?? `exit ${status}`})`);
    console.error(stderr || stdout || "");
    process.exit(2);
  }
  return found;
};
// the design's own controller (design/contract, where it is there) counts for its shape alone: what it imports stays behind
const shapeOnly = (line) => line.startsWith("design/contract/");
const own = (line) => !line.startsWith("design/");

const wrong = [
  ...run("design", "--strict", "false").filter((line) => !shapeOnly(line)),
  ...run("own", "--noUnusedLocals", "--noUnusedParameters", "--noFallthroughCasesInSwitch").filter(
    own,
  ),
];
for (const line of new Set(wrong)) console.error(line);
console.log(wrong.length ? `${wrong.length} type errors` : "types fit");
process.exitCode = wrong.length ? 1 : 0;
