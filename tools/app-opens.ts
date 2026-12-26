// Opens a world in the real app, as a person starts it: Electron's main
// process (`app/main`), the world service it forks and the engine binary it
// supervises, with the renderer built by `pnpm --filter @gaia/app build`. It
// opens the showcase from its kept answers with Jev off, and fails unless the
// world opens, the engine connects through the world service, and nothing
// reports an error: no error on the page's console, no WebGL error, no error
// from main, the world service or the engine, and no process that dies.
//
// A small main of its own (`opens.mjs`) runs before the app's: it gives the run
// its own profile and store, keeps the window hidden and muted, and reads the
// page through its hooks (`window.__lab`).
//
// With --painted it opens one folder of the showcase's code, `v1`, as the painted
// world (`GAIA_WORLD=painted`), which the app builds itself: the engine reads the
// code, the builder makes the world's files, and the page loads its sky and opens
// the code. Then it walks through that world (`painted-walk/walk.ts`), which finds
// empty and black pictures, things that vanish or jump, and keys and clicks that do
// nothing. With --keep, a run that fails leaves its log and pictures of what is wrong
// in a folder.
// Usage: pnpm app-opens [--painted [--keep FOLDER]]

import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { devNull, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { webglErrors } from "../app/main/webgl-errors.ts";
import { showcaseFiles } from "../app/renderer/terrain/showcase-code.ts";
import { cargoEnv } from "./cargo-env.ts";

/** How long the world may take to open. CI's macOS runners draw on a paravirtual GPU, where the first open takes minutes. */
const OPEN_MS = 900_000;

/** How long the walk may take after that. */
const WALK_MS = 480_000;

/** What the page has to do, step by step: what the run waits for, and the script that ends when it is there. The last one tells what opened. */
type Steps = readonly (readonly [waiting: string, script: string])[];

const LAB: Steps = [
  [
    "for the page",
    "new Promise((r) => { const t = () => (window.__lab ? r() : setTimeout(t, 50)); t(); })",
  ],
  ["for the world to open", "window.__lab.open()"],
  // The engine answers the world service's ping once it is up.
  [
    "for the engine to connect",
    "new Promise((r) => { const t = () => (/connected/.test(window.__lab.status()) ? r() : setTimeout(t, 100)); t(); })",
  ],
  ["for frames", "window.__lab.frames(30).then(() => window.__lab.status())"],
];
const PAINTED: Steps = [
  [
    "for the page",
    "new Promise((r) => { const t = () => (window.__painted ? r() : setTimeout(t, 50)); t(); })",
  ],
  [
    "for the world to be built and loaded",
    'window.__painted.ready.then(() => "the world is open")',
  ],
  [
    "for the code",
    'window.__painted.code.page("/").then((page) => page.lines.length + " files and folders to read")',
  ],
];

const { painted, keep } = parseArgs({
  options: {
    painted: { type: "boolean", default: false },
    keep: { type: "string" },
  },
}).values;

const repo = resolve(import.meta.dirname, "..");
const appDir = resolve(repo, "app");
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
execFileSync(pnpm, ["--filter", "@gaia/app", "build"], {
  cwd: repo,
  stdio: ["ignore", "ignore", "inherit"],
  shell: process.platform === "win32",
});
execFileSync("cargo", ["build", "-p", "gaia-engine", "--quiet"], {
  cwd: repo,
  env: cargoEnv(),
  stdio: "inherit",
});

const scratch = mkdtempSync(join(tmpdir(), "gaia-opens-"));
const out = join(scratch, "out.json");
const opens = join(scratch, "opens.mjs");
const walk = join(scratch, "walk.mjs");
if (painted) {
  await build({
    entryPoints: [resolve(repo, "tools/painted-walk/walk.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    external: ["electron"],
    outfile: walk,
  });
}
writeFileSync(
  opens,
  `import { app } from "electron";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
process.stdout.on("error", () => {});
process.stderr.on("error", () => {});
const { appDir, appMain, out, profile, openMs, steps, walk, walkMs, scratch } = JSON.parse(process.env.GAIA_OPENS);
const began = Date.now();
const problems = [];
const messages = [];
let result = null;
let walked = null;
const done = (opened) => {
  if (result !== null) return;
  result = { opened, problems, messages, walked };
  writeFileSync(out, JSON.stringify(result));
  // Quits as a person does, so that the app ends its own processes.
  app.quit();
};
process.on("uncaughtException", (error) => (problems.push("main threw: " + (error?.stack ?? error)), done(null)));
process.on("unhandledRejection", (error) => (problems.push("main rejected: " + (error?.stack ?? error)), done(null)));
// The app reads its own files and the repository from its path, as when it runs from source.
app.setAppPath(appDir);
app.setPath("userData", profile);
// A hidden window keeps drawing, so the world opens as it does on screen.
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
app.on("child-process-gone", (_, d) => problems.push("the " + (d.name ?? d.type) + " process went: " + d.reason));
app.on("browser-window-created", (_, win) => {
  win.hide();
  win.webContents.setAudioMuted(true);
  win.webContents.setBackgroundThrottling(false);
  win.webContents.on("console-message", (e) => {
    if (e.level === "warning" || e.level === "error") messages.push(e.message);
    if (e.level === "error") problems.push("the page: " + e.message);
  });
  win.webContents.on("render-process-gone", (_, d) => problems.push("the page's process went: " + d.reason));
  win.webContents.once("did-finish-load", async () => {
    const run = (js) => win.webContents.executeJavaScript(js);
    let waiting = "";
    const lateAfter = (ms) => setTimeout(() => (problems.push("still waiting " + waiting + " after " + ms / 1000 + " s"), done(null)), ms);
    let late = lateAfter(openMs);
    try {
      let status = "";
      for (const [forWhat, script] of steps) {
        waiting = forWhat;
        status = await run(script);
      }
      clearTimeout(late);
      if (walk) {
        waiting = "for the walk to end";
        late = lateAfter(walkMs);
        const { walkThrough } = await import(pathToFileURL(walk).href);
        const opened = Date.now();
        const { log, problems: wrong, pictures } = await walkThrough(win);
        clearTimeout(late);
        const [toOpen, toWalk] = [opened - began, Date.now() - opened].map((ms) => Math.round(ms / 1000));
        log.push("the world was open after " + toOpen + " s, and the walk took " + toWalk + " s");
        problems.push(...wrong.map((what) => "the walk: " + what));
        walked = { log, pictures: pictures.map(({ name }) => name) };
        for (const { name, png } of pictures) writeFileSync(join(scratch, name + ".png"), png);
      }
      done({ status, title: win.getTitle() });
    } catch (error) {
      clearTimeout(late);
      problems.push("the page: " + (error?.message ?? error));
      done(null);
    }
  });
});
await import(appMain);
`,
);

const electron = createRequire(resolve(appDir, "package.json"))(
  "electron",
) as string;
/** A folder with the part of the showcase's code that is opened as the painted world. The other world opens from fixtures in the page instead. */
function showcaseFolder(): string {
  const folder = join(scratch, "showcase");
  const bundle = resolve(appDir, "renderer/terrain/fixtures/showcase-code.txt");
  for (const [path, text] of showcaseFiles(readFileSync(bundle, "utf8"))) {
    if (!path.startsWith("v1/")) continue;
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  // A world goes by its project's first commit, and only without one by where the
  // folder lies. This one is the same commit everywhere, so every run has the same world.
  const at = "2026-01-01T00:00:00Z";
  const git = (...args: string[]): void => {
    execFileSync("git", args, {
      cwd: folder,
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: devNull,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_AUTHOR_NAME: "Gaia",
        GIT_AUTHOR_EMAIL: "gaia@example.com",
        GIT_AUTHOR_DATE: at,
        GIT_COMMITTER_NAME: "Gaia",
        GIT_COMMITTER_EMAIL: "gaia@example.com",
        GIT_COMMITTER_DATE: at,
      },
    });
  };
  git("init", "--quiet");
  git("add", "--all");
  git("commit", "--quiet", "--message", "The showcase's code");
  return folder;
}
const env: NodeJS.ProcessEnv = {
  ...process.env,
  GAIA_OPENS: JSON.stringify({
    appDir,
    appMain: pathToFileURL(join(appDir, "out/main/index.js")).href,
    out,
    profile: join(scratch, "profile"),
    openMs: OPEN_MS,
    walkMs: WALK_MS,
    scratch,
    ...(painted && { walk }),
    steps: painted ? PAINTED : LAB,
  }),
  GAIA_PROJECT: painted ? showcaseFolder() : "showcase",
  GAIA_DATA_DIR: join(scratch, "data"),
};
if (painted) env.GAIA_WORLD = "painted";
else delete env.GAIA_WORLD;
delete env.ELECTRON_RUN_AS_NODE;
delete env.ELECTRON_RENDERER_URL;
// Jev is off unless asked for, so the showcase opens from its kept answers alone.
delete env.GAIA_JEV;
const run = spawnSync(electron, [opens], {
  env,
  encoding: "utf8",
  timeout: OPEN_MS + WALK_MS + 60_000,
});
const said = `${run.stdout ?? ""}${run.stderr ?? ""}`;
const result =
  run.status === 0
    ? (JSON.parse(readFileSync(out, "utf8")) as {
        opened: { status: string; title: string } | null;
        problems: string[];
        messages: string[];
        walked: { log: string[]; pictures: string[] } | null;
      })
    : null;
const walked = result?.walked ?? { log: [], pictures: [] };
if (keep !== undefined) {
  mkdirSync(keep, { recursive: true });
  for (const name of walked.pictures) {
    copyFileSync(join(scratch, `${name}.png`), join(keep, `${name}.png`));
  }
}
rmSync(scratch, { recursive: true, force: true });

const problems = [
  ...(result?.problems ?? [`Electron exited with ${run.status ?? run.signal}`]),
];
// Main, the world service and the engine report their errors on Electron's output, each line beginning "gaia:" or
// "gaia-engine:".
for (const l of said.split("\n")) {
  if (/^gaia(-engine)?:/.test(l.trim())) problems.push(`output: ${l.trim()}`);
}
const errors = webglErrors();
for (const message of result?.messages ?? []) errors.note(message);
if (errors.count() > 0) problems.push(errors.summary());

if (result?.opened !== undefined && result.opened !== null) {
  console.log(
    `app-opens: the showcase opened in the app; ${result.opened.status}; the window reads "${result.opened.title}".`,
  );
}
for (const line of walked.log) console.log(`app-opens: ${line}`);
for (const p of problems) console.log(`app-opens: ${p}`);
if (keep !== undefined && problems.length > 0) {
  const lines = [...walked.log, ...problems, ...(result?.messages ?? []), said];
  writeFileSync(join(keep, "log.txt"), `${lines.join("\n")}\n`);
}
if (
  result?.opened === undefined ||
  result.opened === null ||
  problems.length > 0
) {
  if (said.trim() !== "") {
    console.log(`app-opens: Electron printed:\n${said.trim()}`);
  }
  process.exitCode = 1;
}
