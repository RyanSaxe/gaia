// Builds the world of the example that comes with the app, with the builder of the app
// as it was built last, and puts it where electron-builder takes it from. The builder
// names a world after its own code, so each release needs a new one.
//
// It runs in the app's Electron, started as Node, as the app's builder does.
// Usage: pnpm --filter @gaia/app build && pnpm example [--from FOLDER]

import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { BUILDER_FLAGS } from "../app/builder/flags.ts";
import { checkMade, nameMade, noteMade } from "../app/example/made.ts";

const appDir = resolve(import.meta.dirname, "../app");
const { from } = parseArgs({
  options: {
    from: { type: "string", default: join(appDir, "example") },
  },
}).values;
const source = resolve(from);
const folder = join(appDir, "dist-example");
const entry = join(appDir, "out/main/builder.js");
if (!existsSync(entry)) {
  throw new Error("Build the app first: pnpm --filter @gaia/app build");
}
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
execFileSync(pnpm, ["exec", "install-electron"], {
  cwd: appDir,
  stdio: "inherit",
  shell: process.platform === "win32",
});

// Both may change while it is built, and then it belongs to neither.
const madeOf = { source, builder: pathToFileURL(entry) };
const name = await nameMade(madeOf);
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
for (const file of ["graph.json", "code.txt", "answers.json"]) {
  cpSync(join(source, file), join(folder, file));
}
const scratch = join(folder, "scratch");
await build({
  entryPoints: [resolve(import.meta.dirname, "example-run.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: join(scratch, "run.mjs"),
});
const electron = createRequire(join(appDir, "package.json"))(
  "electron",
) as string;
execFileSync(
  electron,
  [...BUILDER_FLAGS, join(scratch, "run.mjs"), folder, scratch, entry],
  { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: "inherit" },
);
rmSync(scratch, { recursive: true, force: true });
await noteMade(folder, name);
await checkMade(folder, madeOf);

const bytes = readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((file) => file.isFile())
  .map((file) => statSync(join(file.parentPath, file.name)).size)
  .reduce((sum, size) => sum + size, 0);
console.log(`example: ${Math.round(bytes / 1e6)} MB in ${folder}`);
