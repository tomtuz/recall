// The server allows no inline script (Recall.Api/Common/SafetyHeaders.cs). The design's build writes one into
// index.html, which fetches the theme's page ahead: here it becomes a file with a hash in its name.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/** @returns {import("vite").Plugin} */
export const aheadFile = () => {
  let base = "/";
  return {
    name: "recall-ahead-file",
    apply: "build",
    configResolved(config) {
      base = config.base;
    },
    async writeBundle({ dir }) {
      const page = path.join(dir, "index.html");
      const html = await readFile(page, "utf8");
      const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
      if (inline.length !== 1)
        throw new Error(`index.html: ${inline.length} inline scripts, expected the design's one`);
      const [tag, code] = inline[0];
      const name = `assets/ahead-${createHash("sha256").update(code).digest("base64url").slice(0, 8)}.js`;
      await writeFile(path.join(dir, name), code);
      const next = html.replace(tag, () => `<script src="${base}${name}"></script>`);
      if (/<script(?![^>]*\bsrc=)/.test(next))
        throw new Error("index.html still has an inline script");
      await writeFile(page, next);
    },
  };
};
