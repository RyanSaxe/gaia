// Plans the showcase as a painted world, builds its sky, paints and packs a
// stone of each form, and writes a checksum of every piece. CI compares the files
// of macOS, Windows and Linux, because the same plan has to give the same world
// everywhere.
//
// It runs the builder's own code in the app's Electron, started as Node. The
// two do not reckon alike: their versions of V8 differ in the last digit of
// functions such as `Math.sin`.
// Usage: pnpm painted-checksum [--out FILE]

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { BUILDER_FLAGS } from "../app/builder/flags.ts";

const { out } = parseArgs({ options: { out: { type: "string" } } }).values;
const repo = resolve(import.meta.dirname, "..");
const appDir = resolve(repo, "app");
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
execFileSync(pnpm, ["--filter", "@gaia/app", "exec", "install-electron"], {
  cwd: repo,
  stdio: "inherit",
  shell: process.platform === "win32",
});

const scratch = mkdtempSync(join(tmpdir(), "gaia-checksum-"));
try {
  await build({
    entryPoints: {
      run: resolve(repo, "tools/painted-checksum-run.ts"),
      "builder-thread": resolve(appDir, "builder/thread.ts"),
    },
    bundle: true,
    platform: "node",
    format: "esm",
    outdir: scratch,
    outExtension: { ".js": ".mjs" },
  });
  const electron = createRequire(resolve(appDir, "package.json"))(
    "electron",
  ) as string;
  execFileSync(
    electron,
    [...BUILDER_FLAGS, join(scratch, "run.mjs"), scratch],
    {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      stdio: "inherit",
    },
  );
  const checksums = readFileSync(join(scratch, "checksums.txt"), "utf8");
  if (out === undefined) process.stdout.write(checksums);
  else writeFileSync(out, checksums);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
