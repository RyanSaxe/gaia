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
// the code.
// Usage: pnpm app-opens [--painted]

import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { webglErrors } from "../app/main/webgl-errors.ts";
import { showcaseFiles } from "../app/renderer/terrain/showcase-code.ts";
import { cargoEnv } from "./cargo-env.ts";

/** How long the world may take to open. CI's macOS runners draw on a paravirtual GPU, where the first open takes minutes. */
const OPEN_MS = 900_000;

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

const { painted } = parseArgs({
  options: { painted: { type: "boolean", default: false } },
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
writeFileSync(
  opens,
  `import { app } from "electron";
import { writeFileSync } from "node:fs";
process.stdout.on("error", () => {});
process.stderr.on("error", () => {});
const { appDir, appMain, out, profile, openMs, steps } = JSON.parse(process.env.GAIA_OPENS);
const problems = [];
const messages = [];
let result = null;
const done = (opened) => {
  if (result !== null) return;
  result = { opened, problems, messages };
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
    const late = setTimeout(() => (problems.push("still waiting " + waiting + " after " + openMs / 1000 + " s"), done(null)), openMs);
    try {
      let status = "";
      for (const [forWhat, script] of steps) {
        waiting = forWhat;
        status = await run(script);
      }
      clearTimeout(late);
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
  timeout: OPEN_MS + 60_000,
});
const said = `${run.stdout ?? ""}${run.stderr ?? ""}`;
const result =
  run.status === 0
    ? (JSON.parse(readFileSync(out, "utf8")) as {
        opened: { status: string; title: string } | null;
        problems: string[];
        messages: string[];
      })
    : null;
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
for (const p of problems) console.log(`app-opens: ${p}`);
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
