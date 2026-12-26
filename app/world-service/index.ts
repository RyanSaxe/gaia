// The world service, a utility process between the renderer and the engine.
// It opens the world for each page's folder, or offers the start page when main
// names none, and sends progress and the finished `WorldDocument` over the
// page's MessagePort. While a world is open, it polls the folder for new commits
// and sends each thing's new vitality from `refreshWorld`.

import { existsSync } from "node:fs";
import type { EngineClient } from "@gaia/schema";
import type { MessagePortMain } from "electron";
import type { FromBuilder } from "../builder/protocol.ts";
import { EXAMPLE_NAME, EXAMPLE_ROOT } from "../example/named.ts";
import { openExample } from "../example/open.ts";
import { type BuilderClient, createBuilderClient } from "./builder-client.ts";
import { followCommits } from "./commits.ts";
import { createEngineClient } from "./engine-client.ts";
import { catchUpLater, fetchFrom } from "./fetching.ts";
import { refreshWorld, openWorld } from "./open-world.ts";
import {
  type FromPainted,
  type OpenedCode,
  PaintedPage,
  isFromPainted,
} from "./painted-world.ts";
import { patient } from "./patient.ts";
import { type Planner, startPlanner } from "./planner.ts";
import type {
  EngineStatus,
  FromMain,
  FromRenderer,
  StartChoice,
  StartOffer,
  Standing,
  ToMain,
  ToRenderer,
  WorldDocument,
} from "./protocol.ts";
import {
  forgetRecent,
  keepPainting,
  keepRecent,
  keepLastSpot,
  keepStanding,
  offeredWorlds,
  lastSpotIn,
  recentWorlds,
  standingIn,
} from "./recent.ts";
import { paintingsOf, takeDown } from "./lasting-pictures.ts";
import type { Why } from "./unbuilt.ts";

const parent = process.parentPort;
const toMain = (message: ToMain): void =>
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Electron ParentPort.postMessage takes a single message argument (not Window.postMessage)
  parent.postMessage(message);

/** The way to the engine that runs right now. */
const wire = createEngineClient((line) =>
  toMain({ type: "engine.send", line }),
);
/** Whom everything here asks. For painted worlds it asks again when the engine ends (`patient.ts`). */
let engine: EngineClient = wire;
/** The builder of painted worlds. Null unless `GAIA_WORLD=painted`. */
let builder: BuilderClient | null = null;
/** The painted world of the page that is open, if it shows one. */
let painted: PaintedPage | null = null;
let status: EngineStatus = { state: "starting" };
let renderer: MessagePortMain | null = null;
/** Resolves when the page is gone and all it sent has been heard. */
let rendererGone: Promise<void> = Promise.resolve();
let root: string | null = null;

const noop = (): void => {};

/** Resolves once an engine answers a ping. The `engine.down` handler replaces it with an unresolved one. */
let connected = settleable();
function settleable(): {
  promise: Promise<void>;
  resolve: () => void;
  settled: boolean;
} {
  const s = { promise: Promise.resolve(), resolve: noop, settled: false };
  s.promise = new Promise<void>((resolve) => {
    s.resolve = (): void => {
      s.settled = true;
      resolve();
    };
  });
  return s;
}

/** The folder each page opened and the commit its world was built from or refreshed onto. The page's paintings and positions are stored with that folder, and `sendSource` reads files at that commit. */
const openedOn = new WeakMap<
  MessagePortMain,
  { readonly folder: string; readonly commit?: string }
>();
/** Runs writes to the recent worlds one at a time, so a painting's write cannot overlap the write of the visit it belongs to. */
let keeping: Promise<void> = Promise.resolve();
function keep(write: () => Promise<void>): Promise<void> {
  keeping = keeping
    .then(write)
    .catch((error: unknown) =>
      console.error(
        `gaia: could not keep the recent worlds: ${(error as Error).message}`,
      ),
    );
  return keeping;
}

/** Gaia's app data, which main names. */
function appData(): string {
  const dataDir = process.env.GAIA_DATA_DIR;
  if (dataDir === undefined) {
    throw new Error("GAIA_DATA_DIR names no folder to keep worlds in.");
  }
  return dataDir;
}

/** The folder with the example that comes with the app, which main names. */
function exampleFolder(): string {
  const folder = process.env.GAIA_EXAMPLE_DIR;
  if (folder === undefined) {
    throw new Error("GAIA_EXAMPLE_DIR names no folder with the example.");
  }
  return folder;
}

/** Settles the pending consent question, if any. A new page load rejects it. */
let consenting: {
  resolve: (approve: boolean) => void;
  reject: (e: Error) => void;
} | null = null;

function send(port: MessagePortMain | null, message: ToRenderer): void {
  port?.postMessage(message);
}

function report(next: EngineStatus): void {
  status = next;
  send(renderer, { type: "engine.status", status });
}

async function connect(): Promise<void> {
  try {
    const { version } = await wire.call("engine.ping", {});
    report({ state: "connected", version });
    connected.resolve();
  } catch (error) {
    // The engine exited during the ping. Its restart sends `engine.up`, which pings again.
    console.error(`gaia: engine.ping failed: ${(error as Error).message}`);
  }
}

/** Waits for an engine, for at most 20 seconds. The page of a painted world says itself that it waits, and goes on whenever the engine is there. */
async function engineUp(): Promise<void> {
  if (builder !== null) return connected.promise;
  const up = await Promise.race([
    connected.promise.then(() => true),
    new Promise<false>((r) => setTimeout(() => r(false), 20_000)),
  ]);
  if (!up) {
    throw new Error("The engine did not start. Build it with pnpm engine.");
  }
}

/** Sends one page the start page's offer: the worlds opened before, and why the last choice could not be opened, if it couldn't. */
async function offerStart(
  port: MessagePortMain,
  failed: Omit<StartOffer, "recent"> = {},
): Promise<void> {
  try {
    await engineUp();
    const recent = await offeredWorlds(engine, (project) =>
      paintingsOf(appData(), project),
    ).catch((error: Error) => {
      if (builder === null) throw error;
      // A painted world can be chosen all the same.
      console.error(`gaia: there are no recent worlds: ${error.message}`);
      return [];
    });
    // The other world can't open the example.
    const own = recent.filter(({ example }) => !example || builder !== null);
    send(port, { type: "world.start", offer: { recent: own, ...failed } });
  } catch (error) {
    send(port, {
      type: "world.failed",
      root: "",
      message: (error as Error).message,
    });
  }
}

/**
 * Sends the lines of a file in the world `port` opened, which the engine reads at that world's commit. Sends null
 * when the file cannot be read or is outside the folder.
 */
async function sendSource(port: MessagePortMain, path: string): Promise<void> {
  const opened = openedOn.get(port);
  let lines: readonly string[] | null = null;
  if (opened !== undefined) {
    try {
      lines = (
        await engine.call("project.source", {
          root: opened.folder,
          path,
          ...(opened.commit === undefined ? {} : { commit: opened.commit }),
        })
      ).lines;
    } catch {
      lines = null;
    }
  }
  send(port, { type: "world.source", path, lines });
}

/** The page whose folder is polled for new commits, and what stops that. */
let watching: {
  readonly port: MessagePortMain;
  readonly stop: () => void;
} | null = null;

/** Stops fetching the page's repository, which could not be reached as it opened. */
let stopCatchingUp = noop;

function stopWatching(): void {
  watching?.stop();
  watching = null;
}

/**
 * Polls the folder of the world `port` shows. On each new commit, `refreshWorld` judges the world again and the page
 * gets each thing's new vitality. One refresh runs at a time, and after a failed refresh the next commit tries again. A
 * world read from disk has no commit, so it is not polled.
 */
function watchCommits(port: MessagePortMain, document: WorldDocument): void {
  stopWatching();
  if (document.commit === undefined) return;
  let shown = document;
  const refresh = async (now: string): Promise<void> => {
    const started = Date.now();
    const refreshed = await refreshWorld(engine, shown);
    if (watching?.port !== port) return;
    shown = refreshed.shown;
    openedOn.set(port, {
      folder: shown.root,
      ...(shown.commit === undefined ? {} : { commit: shown.commit }),
    });
    if (refreshed.update !== null) send(port, refreshed.update);
    const changed = Object.keys(refreshed.update?.vitality ?? {}).length;
    console.log(
      `gaia: refreshed ${shown.root} at ${now.slice(0, 8)} in ${Date.now() - started} ms: ${changed} things' vitality changed${shown.commit === now ? "" : "; the land changed, so its new layout appears at the next open"}`,
    );
  };
  const stop = followCommits(engine, shown.root, document.commit, refresh);
  watching = { port, stop };
}

function placeOf(folder: string, github: string | undefined): StartChoice {
  if (folder === EXAMPLE_ROOT) return { example: true };
  return github === undefined
    ? { folder }
    : { address: `github.com/${github}` };
}

/** Sends the page back to the start page, because no world came of a folder. */
function offerFailed(
  port: MessagePortMain,
  folder: string,
  why: Why,
  github?: string,
): Promise<void> {
  const place = placeOf(folder, github);
  return offerStart(port, { failed: { place, why } });
}

/** Opens the painted world for one page. `cloned` is the "owner/repo" of a clone. */
async function paint(
  port: MessagePortMain,
  painter: BuilderClient,
  folder: string,
  cloned?: string,
): Promise<void> {
  // A page that is loaded again opens the clone as a folder.
  const recent = await recentWorlds(engine);
  const last = recent.find(({ root: at }) => at === folder);
  const github = cloned ?? last?.github;
  const isExample = folder === EXAMPLE_ROOT;
  const usual = {
    engine,
    builder: painter,
    tell: (message: ToRenderer): void => send(port, message),
  };
  const { start, ...source } = isExample
    ? await openExample(exampleFolder(), usual)
    : { ...usual, start: undefined };
  // It may have been reloaded while the engine started or a repository was cloned.
  if (port !== renderer) return;
  const opened = ({ projectId, name: called, commit }: OpenedCode): void => {
    const name = isExample ? EXAMPLE_NAME : (github ?? called);
    toMain({ type: "world.opened", root: folder, name });
    void keep(() =>
      keepRecent(engine, {
        root: folder,
        name,
        ...(isExample && { example: true }),
        ...(github !== undefined && { github }),
        at: Date.now(),
        ...(commit !== undefined && { commit }),
        project: projectId,
      }),
    );
  };
  painted?.close();
  const page = new PaintedPage({
    ...source,
    planner: (code): Planner =>
      startPlanner(new URL("./plan-thread.js", import.meta.url), code),
    ready: engineUp,
    root: folder,
    dataDir: appData(),
    project: last?.project,
    opened,
    failed: (why): void => void offerFailed(port, folder, why, github),
    standing: async (): Promise<Standing | undefined> => {
      // A page that is loaded again has just sent it.
      await keeping;
      return (await standingIn(engine, folder)) ?? start;
    },
  });
  painted = page;
  openedOn.set(port, { folder });
  await page.open();
}

/** Opens the world for one page and sends every message to that page's port only. `github` is the "owner/repo" of a clone. */
async function open(
  port: MessagePortMain,
  folder: string,
  github?: string,
): Promise<void> {
  try {
    await engineUp();
    if (builder !== null) return await paint(port, builder, folder, github);
    const document = await openWorld({
      engine,
      root: folder,
      progress: (opening) => send(port, { type: "world.progress", opening }),
      consent: (plan) =>
        new Promise<boolean>((resolve, reject) => {
          consenting = { resolve, reject };
          send(port, { type: "world.consent", plan });
        }),
    });
    console.log(`gaia: opened ${folder}: ${document.summary}`);
    const stood = await lastSpotIn(engine, folder);
    send(port, {
      type: "world.document",
      document,
      ...(stood === undefined ? {} : { stood }),
    });
    const name = github ?? document.facts.repository.name;
    toMain({ type: "world.opened", root: folder, name });
    openedOn.set(port, {
      folder,
      ...(document.commit === undefined ? {} : { commit: document.commit }),
    });
    watchCommits(port, document);
    await keep(() =>
      keepRecent(engine, {
        root: folder,
        name,
        ...(github === undefined ? {} : { github }),
        at: Date.now(),
        ...(document.commit === undefined ? {} : { commit: document.commit }),
      }),
    );
  } catch (error) {
    const message = (error as Error).message;
    console.error(`gaia: could not open ${folder}: ${message}`);
    if (builder !== null) return offerFailed(port, folder, "build", github);
    send(port, { type: "world.failed", root: folder, message });
  }
}

/**
 * Opens a GitHub repository. The engine checks its address with GitHub while the
 * start page still shows, so a bad address is reported there. The wait then shows
 * the clone, or the fetch into an earlier clone, as the reading stage, and the
 * painted world's page as the fetching stage.
 */
async function openAddress(
  port: MessagePortMain,
  address: string,
): Promise<void> {
  const started = Date.now();
  try {
    await engineUp();
    const fetched = await fetchFrom({
      engine,
      notes: wire,
      address,
      takesCopy: builder !== null,
      progress: (opening) => send(port, { type: "world.progress", opening }),
    });
    if ("why" in fetched) {
      return offerStart(port, { refused: { address, why: fetched.why } });
    }
    const { root: folder, github, isBehind } = fetched;
    console.log(
      `gaia: ${isBehind ? "opens its copy of" : "fetched"} ${github} after ${Date.now() - started} ms`,
    );
    await open(port, folder, github);
    if (isBehind && builder !== null && port === renderer) {
      stopCatchingUp = catchUpLater(engine, address);
    }
  } catch (error) {
    console.error(
      `gaia: could not reach ${address}: ${(error as Error).message}`,
    );
    return offerStart(port, { refused: { address, why: "offline" } });
  }
}

/** Opens the place chosen on the start page. */
function choose(port: MessagePortMain, place: StartChoice): Promise<void> {
  if ("example" in place) return open(port, EXAMPLE_ROOT);
  if ("address" in place) return openAddress(port, place.address);
  const { folder } = place;
  return builder !== null && !existsSync(folder)
    ? offerStart(port, { gone: folder })
    : open(port, folder);
}

function keepForPort(
  port: MessagePortMain,
  write: (folder: string) => Promise<void>,
): void {
  const opened = openedOn.get(port);
  if (opened !== undefined) void keep(() => write(opened.folder));
}

type ForRecent = Extract<
  FromRenderer,
  {
    type: "world.painting" | "world.standing" | "world.stood" | "world.forget";
  }
>;

const FOR_RECENT: ReadonlySet<string> = new Set<ForRecent["type"]>([
  "world.painting",
  "world.standing",
  "world.stood",
  "world.forget",
]);
const isForRecent = (message: FromRenderer): message is ForRecent =>
  FOR_RECENT.has(message.type);

/** Keeps or drops what the recent worlds hold. */
function changeRecent(port: MessagePortMain, m: ForRecent): void {
  switch (m.type) {
    case "world.painting":
      keepForPort(port, (folder) => keepPainting(engine, folder, m.painting));
      break;
    case "world.standing":
      keepForPort(port, (folder) => keepStanding(engine, folder, m.standing));
      break;
    case "world.stood":
      keepForPort(port, (folder) => keepLastSpot(engine, folder, m.stood));
      break;
    case "world.forget":
      void keep(async () => {
        const gone = await forgetRecent(engine, m.root);
        if (gone !== undefined) await takeDown(appData(), gone);
      });
      break;
    default:
      m satisfies never;
  }
}

function handleRendererMessage(
  port: MessagePortMain,
  m: Exclude<FromRenderer, FromPainted | ForRecent>,
): void {
  switch (m.type) {
    case "world.open":
      void (root === null ? offerStart(port) : open(port, root));
      break;
    case "world.choose":
      void choose(port, m.place);
      break;
    case "world.source":
      void sendSource(port, m.path);
      break;
    case "world.consent":
      consenting?.resolve(m.approve);
      consenting = null;
      break;
  }
}

function attachRendererPort(
  nextRoot: string | null,
  port: MessagePortMain | null,
): void {
  renderer?.close();
  stopWatching();
  stopCatchingUp();
  painted?.close();
  painted = null;
  // The old page can no longer answer the consent question. The next page's opening asks again.
  consenting?.reject(new Error("The page that was asked went away."));
  consenting = null;
  root = nextRoot;
  renderer = port;
  rendererGone = new Promise((resolve) => {
    if (port === null) resolve();
    else port.once("close", resolve);
  });
  port?.on("message", (e) => {
    const message = e.data as FromRenderer;
    if (isFromPainted(message)) void painted?.hear(message);
    else if (isForRecent(message)) changeRecent(port, message);
    else handleRendererMessage(port, message);
  });
  port?.start();
  report(status);
}

/** Keeps what the last page said as it went away. */
async function settle(): Promise<void> {
  await rendererGone;
  await keeping;
  toMain({ type: "service.settled" });
}

function attachBuilder(port: MessagePortMain | undefined): void {
  if (port === undefined) throw new Error("The builder came without a port.");
  const client = builder ?? createBuilderClient();
  port.on("message", (event) => client.receive(event.data as FromBuilder));
  port.start();
  client.connect((message) => port.postMessage(message));
  builder = client;
  engine = patient(wire, engineUp);
}

type OfEngine = Extract<
  FromMain,
  { type: "engine.up" | "engine.down" | "engine.line" }
>;
const isOfEngine = (message: FromMain): message is OfEngine =>
  message.type.startsWith("engine.");

function hearEngine(message: OfEngine): void {
  switch (message.type) {
    case "engine.up":
      void connect();
      break;
    case "engine.down":
      wire.disconnect(`The engine ${message.reason}.`);
      if (connected.settled) connected = settleable();
      report({ state: "restarting" });
      break;
    case "engine.line":
      wire.receive(message.line);
      break;
    default:
      message satisfies never;
  }
}

function hearMain(
  message: Exclude<FromMain, OfEngine>,
  ports: readonly MessagePortMain[],
): void {
  switch (message.type) {
    case "builder.port":
      attachBuilder(ports[0]);
      break;
    case "builder.down":
      builder?.disconnect(`The builder ${message.reason}.`);
      break;
    case "app.closing":
      void settle();
      break;
    case "renderer.port":
      attachRendererPort(message.root, ports[0] ?? null);
      break;
  }
}

parent.on("message", (event) => {
  const message = event.data as FromMain;
  if (isOfEngine(message)) hearEngine(message);
  else hearMain(message, event.ports);
});
