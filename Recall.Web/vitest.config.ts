import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { leaveOut } from "./design/projects/recall/tools/app/ships.mjs";
import { smallFiles } from "./design/projects/recall/tools/app/small.mjs";
import { adapt } from "./tools/adapt.mjs";
import { overlay } from "./tools/overlay.mjs";

// Unit tests of the app's own modules and of the design as the app shows it: plain Node, no DOM;
// a11y.test.js opts into jsdom. Real-browser behaviour is covered by tests/api.
export default defineConfig({
  plugins: [overlay(import.meta.dirname), adapt(), leaveOut(), smallFiles(), react()],
  test: {
    environment: "node",
    include: ["tests/**/*.test.js"],
    setupFiles: ["tests/setup.js"],
    maxWorkers: 2,
    unstubGlobals: true,
  },
});
