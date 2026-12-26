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
// nothing. With --keep, a run leaves its log in a folder, with pictures of what is wrong.
//
// --software is for machines without a graphics chip, where a program draws in its place.
// It is slow, so the window is small, and nobody walks: the window is looked at once.
// Usage: pnpm app-opens [--painted [--software mesa|warp] [--keep FOLDER]]

import { execFileSync, spawn } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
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
import { showcaseFiles } from "../app/example/files.ts";
import { cargoEnv } from "./cargo-env.ts";

/** How long each step may take, such as the building of the world. CI's macOS runners draw on a paravirtual GPU, where the first open takes minutes. */
const OPEN_MS = 900_000;

/** The same where a program draws. */
const SLOW_MS = 2_400_000;

/** What Electron is told for each program that can draw in the place of a chip: Mesa's on Linux, and that of Windows. Chromium brings one as well, SwiftShader, but its process dies over the painted sky, holding 11 GB. */
const SOFTWARE: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  mesa: { "use-angle": "gl", "ignore-gpu-blocklist": "" },
  warp: { "use-angle": "d3d11-warp", "ignore-gpu-blocklist": "" },
};
/** A program takes longer for a picture than a chip may. */
const PATIENT = {
  "disable-gpu-watchdog": "",
  "force-device-scale-factor": "1",
};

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
    "for the world to be built",
    "Promise.race([window.__painted.ready, new Promise((r) => { const t = () => (window.__painted.made() >= 1 || window.__painted.loaded() > 0 ? r() : setTimeout(t, 200)); t(); })])",
  ],
  [
    "for the world to be loaded and drawn",
    'window.__painted.ready.then(() => "the world is open")',
  ],
  [
    "for the code",
    'window.__painted.code.page("/").then((page) => page.lines.length + " files and folders to read")',
  ],
];

const { painted, software, keep } = parseArgs({
  options: {
    painted: { type: "boolean", default: false },
    software: { type: "string" },
    keep: { type: "string" },
  },
}).values;
const switches = software === undefined ? {} : SOFTWARE[software];
if (switches === undefined) {
  throw new Error(`--software is one of ${Object.keys(SOFTWARE).join(", ")}.`);
}
const isSlow = software !== undefined;
const openMs = isSlow ? SLOW_MS : OPEN_MS;
const walkMs = isSlow ? SLOW_MS / 2 : WALK_MS;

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
/** What went on, line by line, for whoever waits. A file, since Electron's output doesn't come through on every system. */
const went = join(scratch, "went.txt");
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
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
process.stdout.on("error", () => {});
process.stderr.on("error", () => {});
const { appDir, appMain, out, profile, openMs, steps, walk, walkMs, went, scratch, switches, isSlow } = JSON.parse(process.env.GAIA_OPENS);
const began = Date.now();
const seconds = () => Math.round((Date.now() - began) / 1000);
const held = {};
const note = (what) => appendFileSync(went, "after " + seconds() + " s: " + what + ("GPU" in held ? " (graphics hold " + held.GPU + " MB)" : "") + "\\n");
const wait = (ms) => new Promise((go) => setTimeout(go, ms));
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
// Written again, since what goes wrong while it closes counts too.
app.on("quit", () => writeFileSync(out, JSON.stringify(result)));
process.on("uncaughtException", (error) => (problems.push("main threw: " + (error?.stack ?? error)), done(null)));
process.on("unhandledRejection", (error) => (problems.push("main rejected: " + (error?.stack ?? error)), done(null)));
// The app reads its own files and the repository from its path, as when it runs from source.
app.setAppPath(appDir);
app.setPath("userData", profile);
// A hidden window keeps drawing, so the world opens as it does on screen.
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
// Or macOS might ask whoever sits there for the password of their keychain.
app.commandLine.appendSwitch("use-mock-keychain");
for (const [name, value] of Object.entries(switches)) app.commandLine.appendSwitch(name, value);
// How much each process holds.
void app.whenReady().then(() => setInterval(() => {
  for (const { type, memory } of app.getAppMetrics()) held[type] = Math.round(memory.workingSetSize / 1024);
}, 2000).unref());
app.on("child-process-gone", (_, d) => {
  note("a process went: " + (d.name ?? d.type));
  problems.push("the " + (d.name ?? d.type) + " process went: " + d.reason + ", exit code " + d.exitCode + (d.type in held ? ", it held " + held[d.type] + " MB" : ""));
  // The page would load again, and nobody waits for that here.
  if (d.type === "GPU") done(null);
});
app.on("browser-window-created", (_, win) => {
  // The window takes its size and is shown only after this event.
  setImmediate(() => {
    if (isSlow) {
      win.setMinimumSize(1, 1);
      win.setContentSize(320, 200);
    }
    // Some systems draw only a window that is there, and on a CI machine nobody looks.
    if (!(isSlow && process.env.CI)) win.hide();
  });
  win.webContents.setAudioMuted(true);
  win.webContents.setBackgroundThrottling(false);
  win.webContents.on("console-message", (e) => {
    if (e.level === "warning" || e.level === "error") messages.push(e.message);
    if (e.level === "error") problems.push("the page: " + e.message);
  });
  win.webContents.on("render-process-gone", (_, d) => {
    problems.push("the page's process went: " + d.reason);
    done(null);
  });
  win.webContents.once("did-finish-load", async () => {
    const run = (js) => win.webContents.executeJavaScript(js);
    let waiting = "";
    // The window as it stands, since nobody can look at a CI machine. A page that is busy may give none.
    const pictured = async (name) => {
      const image = await Promise.race([win.webContents.capturePage().catch(() => {}), wait(20_000)]);
      if (image) writeFileSync(join(scratch, name + ".png"), image.toPNG());
      else note("the window gives no picture");
    };
    const lateAfter = (ms) => setTimeout(() => {
      problems.push("still waiting " + waiting + " after " + ms / 1000 + " s");
      void pictured("late").finally(() => done(null));
    }, ms);
    // Says how far the world is, and that the page is busy when it doesn't answer.
    const follow = async () => {
      let last = {};
      for (let minutes = 5; result === null; ) {
        await wait(3000);
        const is = await Promise.race([
          run("window.__painted && { built: Math.floor(window.__painted.made() * 20) * 5, loaded: Math.floor(window.__painted.loaded() * 4) * 25 }").catch(() => {}),
          wait(10_000).then(() => ({ isBusy: true })),
        ]);
        for (const [what, share] of Object.entries(is ?? {})) {
          if (last[what] === share) continue;
          note(what === "isBusy" ? "the page is busy" : share + " % of the world " + what);
        }
        last = is ?? last;
        if (seconds() < minutes * 60) continue;
        await pictured("after-" + String(minutes).padStart(2, "0") + "-minutes");
        minutes += 5;
      }
    };
    note("the page is there");
    if (walk) void follow();
    let late;
    try {
      let status = "";
      for (const [forWhat, script] of steps) {
        waiting = forWhat;
        late = lateAfter(openMs);
        status = await run(script);
        clearTimeout(late);
        note("no more waiting " + forWhat);
      }
      if (walk) {
        waiting = "for the walk to end";
        late = lateAfter(walkMs);
        const { lookOnce, walkThrough } = await import(pathToFileURL(walk).href);
        const opened = Date.now();
        const { log, problems: wrong, pictures } = await (isSlow ? lookOnce : walkThrough)(win);
        clearTimeout(late);
        const [toOpen, toWalk] = [opened - began, Date.now() - opened].map((ms) => Math.round(ms / 1000));
        log.push("the world was open after " + toOpen + " s, and the walk took " + toWalk + " s");
        problems.push(...wrong.map((what) => "the walk: " + what));
        walked = { log };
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
  const bundle = resolve(appDir, "example/code.txt");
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
        // Git reads no other name of the empty device on Windows, and the engine uses this one as well.
        GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : devNull,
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
    openMs,
    walkMs,
    switches: { ...switches, ...(isSlow && PATIENT) },
    isSlow,
    went,
    scratch,
    ...(painted && { walk }),
    steps: painted ? PAINTED : LAB,
  }),
  GAIA_PROJECT: painted ? showcaseFolder() : "showcase",
  GAIA_DATA_DIR: join(scratch, "data"),
};
// Mesa takes no chip then, even where one is.
if (software === "mesa") env.LIBGL_ALWAYS_SOFTWARE = "1";
if (painted) env.GAIA_WORLD = "painted";
else delete env.GAIA_WORLD;
delete env.ELECTRON_RUN_AS_NODE;
delete env.ELECTRON_RENDERER_URL;
// Jev is off unless asked for, so the showcase opens from its kept answers alone.
delete env.GAIA_JEV;
/** Every step may take its time, and then the walk. An app that hangs while it closes may hear no softer signal. */
const MOST_MS = 2 * openMs + walkMs + 60_000;
interface Ended {
  readonly code: number | string | null;
  readonly said: string;
}
function ended(): Promise<Ended> {
  return new Promise((resolveEnd) => {
    const app = spawn(electron, [opens], {
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let said = "";
    for (const from of [app.stdout, app.stderr]) {
      from.setEncoding("utf8").on("data", (more: string) => (said += more));
    }
    let told = 0;
    const tell = (): void => {
      const lines = existsSync(went)
        ? readFileSync(went, "utf8").split("\n").slice(0, -1)
        : [];
      for (const line of lines.slice(told)) console.log(`app-opens: ${line}`);
      told = lines.length;
    };
    const telling = setInterval(tell, 1000);
    const late = setTimeout(() => app.kill("SIGKILL"), MOST_MS);
    const end = (code: Ended["code"]): void => {
      clearInterval(telling);
      clearTimeout(late);
      tell();
      resolveEnd({ code, said });
    };
    app.once("error", (error) => end(error.message));
    app.once("close", (code, signal) => end(code ?? signal));
  });
}
const { code: endCode, said } = await ended();
const result = existsSync(out)
  ? (JSON.parse(readFileSync(out, "utf8")) as {
      opened: { status: string; title: string } | null;
      problems: string[];
      messages: string[];
      walked: { log: string[] } | null;
    })
  : null;
const walked = result?.walked ?? { log: [] };
if (keep !== undefined) {
  mkdirSync(keep, { recursive: true });
  for (const name of readdirSync(scratch)) {
    if (!name.endsWith(".png")) continue;
    copyFileSync(join(scratch, name), join(keep, name));
  }
}

const problems = [...(result?.problems ?? [])];
if (endCode !== 0) problems.push(`Electron ended with ${endCode}`);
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
if (keep !== undefined) {
  const progress = existsSync(went) ? readFileSync(went, "utf8") : "";
  const lines = [
    progress,
    ...walked.log,
    ...problems,
    ...(result?.messages ?? []),
    said,
  ];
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
// On Windows a process that has just ended may hold its files for a moment.
rmSync(scratch, {
  recursive: true,
  force: true,
  maxRetries: 10,
  retryDelay: 200,
});
