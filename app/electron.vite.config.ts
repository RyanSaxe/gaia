// Builds the app's bundles: the main process, the world service and the builder
// with its worker thread, which run in Node, the preload script, and the
// renderer's pages.

import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import { provingGroundVite } from "../tools/proving-ground.ts";
import app from "./package.json" with { type: "json" };

const here = import.meta.dirname;

export default defineConfig({
  main: {
    build: {
      // Gaia's own packages are TypeScript, which nothing can require at run time, so the build bundles all of them.
      externalizeDeps: {
        exclude: Object.keys(app.dependencies).filter((name) =>
          name.startsWith("@gaia/"),
        ),
      },
      rollupOptions: {
        input: {
          index: resolve(here, "main/index.ts"),
          "world-service": resolve(here, "world-service/index.ts"),
          builder: resolve(here, "builder/index.ts"),
          "builder-thread": resolve(here, "builder/thread.ts"),
        },
      },
    },
  },
  preload: {
    build: {
      rollupOptions: {
        input: { index: resolve(here, "preload/index.ts") },
        // Sandboxed preload scripts must be CommonJS.
        output: { format: "cjs", entryFileNames: "[name].cjs" },
      },
    },
  },
  renderer: {
    root: resolve(here, "renderer"),
    // Builds the proving ground from its plan as the `virtual:proving-ground` module.
    plugins: [provingGroundVite()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(here, "renderer/index.html"),
          painted: resolve(here, "renderer/painted.html"),
        },
      },
    },
  },
});
