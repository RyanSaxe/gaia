// Builds the world of the example that comes with the app, with the builder of the app
// as it was built last, and puts it where electron-builder takes it from. The builder
// names a world after its own code, so each release needs a new one. A world that is
// there already isn't built again.
//
// It runs in the app's Electron, started as Node, as the app's builder does. With
// --check it builds nothing and fails when what is there doesn't belong to the app.
// Usage: pnpm --filter @gaia/app build && pnpm example [--from FOLDER | --check]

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
import { checkMade, isMade, nameMade, noteMade } from "../app/example/made.ts";
import { EXAMPLE_FILES } from "../app/example/read.ts";

const appDir = resolve(import.meta.dirname, "../app");
const { from, check } = parseArgs({
  options: {
    from: { type: "string", default: join(appDir, "example") },
    check: { type: "boolean", default: false },
  },
}).values;
const source = resolve(from);
const folder = join(appDir, "dist-example");
const entry = join(appDir, "out/main/builder.js");
if (!existsSync(entry)) {
  throw new Error("Build the app first: pnpm --filter @gaia/app build");
}
const madeOf = { source, builder: pathToFileURL(entry) };

function takeSource(): void {
  mkdirSync(folder, { recursive: true });
  for (const file of EXAMPLE_FILES) {
    rmSync(join(folder, file), { force: true });
    if (!existsSync(join(source, file))) continue;
    cpSync(join(source, file), join(folder, file));
  }
}

async function makeWorld(): Promise<void> {
  const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
  execFileSync(pnpm, ["exec", "install-electron"], {
    cwd: appDir,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  // Both may change while it is built, and then it belongs to neither.
  const name = await nameMade(madeOf);
  rmSync(folder, { recursive: true, force: true });
  takeSource();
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
}

if (!check) {
  if (await isMade(folder, madeOf)) takeSource();
  else await makeWorld();
}
await checkMade(folder, madeOf);

const bytes = readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((file) => file.isFile())
  .map((file) => statSync(join(file.parentPath, file.name)).size)
  .reduce((sum, size) => sum + size, 0);
console.log(`example: ${Math.round(bytes / 1e6)} MB in ${folder}`);
