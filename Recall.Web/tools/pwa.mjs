import { createHash } from "node:crypto";
import { copyFile, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const source = path.resolve(import.meta.dirname, "../pwa");
const hash = (bytes) => createHash("sha256").update(bytes).digest("base64");
export function pwa() {
  const mode = process.env.RECALL_PWA;
  if (!mode || mode === "off") return false;
  if (!["on", "remove"].includes(mode)) throw Error("Expected RECALL_PWA=on, off or remove");
  return {
    name: "recall-pwa",
    apply: "build",
    config() {
      return { define: { "import.meta.env.RECALL_PWA": JSON.stringify(mode) } };
    },
    writeBundle: {
      order: "post",
      sequential: true,
      async handler({ dir }) {
        const out = (file) => path.join(dir, file);
        const from = (file) => path.join(source, file);
        if (mode === "remove") {
          await copyFile(from("remove.js"), out("sw.js"));
          await writeFile(out("pwa.txt"), "remove");
          return;
        }
        const manifest = JSON.parse(await readFile(out("manifest.webmanifest"), "utf8"));
        manifest.screenshots = [];
        for (const [design, sizes, form_factor] of [
          ["day", "390x844", "narrow"],
          ["night", "1280x800", "wide"],
        ]) {
          const file = `${design}.png`;
          await copyFile(from(file), out(file));
          manifest.screenshots.push({
            src: `/${file}`,
            type: "image/png",
            sizes,
            form_factor,
            label: `Recall course library in ${design} mode`,
          });
        }
        await writeFile(out("manifest.webmanifest"), JSON.stringify(manifest));
        await copyFile(from("start.js"), out("pwa.js"));
        const worker = await readFile(from("sw.js"), "utf8");
        const page = await readFile(out("index.html"), "utf8");
        const files = {};
        let bytes = 0;
        const assets = (await readdir(out("assets")))
          .sort()
          .filter((file) => /\.(js|css|woff2)$/.test(file));
        for (const file of [
          "pwa.js",
          "favicon.svg",
          "apple-touch-icon.png",
          "icon-192.png",
          "icon-512.png",
          ...assets.map((file) => `assets/${file}`),
        ]) {
          const data = await readFile(out(file));
          bytes += data.length;
          files[`/${file}`] = `sha256-${hash(data)}`;
        }
        const version = hash(JSON.stringify([page, files, worker, manifest]));
        const html = page.replace(
          '    <script type="module"',
          `    <meta name="recall-build" content="${version}" />
    <script src="/pwa.js"></script>
    <script type="module"`,
        );
        if (html === page || bytes + Buffer.byteLength(html) > 6 * 1024 * 1024)
          throw Error("Check Recall shell markup and 6 MiB budget");
        files["/"] = `sha256-${hash(html)}`;
        await writeFile(out("index.html"), html);
        await writeFile(out("pwa.txt"), version);
        await writeFile(
          out("sw.js"),
          worker.replace('"RECALL_INVENTORY"', () => JSON.stringify({ version, files })),
        );
      },
    },
  };
}
