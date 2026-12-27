// The world service, a utility process between the renderer, the engine and the
// builder. It opens the painted world of each page's folder, or offers the start
// page when main names none, and sends progress and the finished world over the
// page's MessagePort.

import { existsSync } from "node:fs";
import type { EngineClient } from "@gaia/schema";
import type { MessagePortMain } from "electron";
import type { FromBuilder } from "../builder/protocol.ts";
import { EXAMPLE_NAME, EXAMPLE_ROOT } from "../example/named.ts";
import { openExample } from "../example/open.ts";
import { createBuilderClient } from "./builder-client.ts";
import { createEngineClient } from "./engine-client.ts";
import { catchUpLater, fetchFrom } from "./fetching.ts";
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
  ToMain,
  ToRenderer,
} from "./protocol.ts";
import {
  forgetRecent,
  keepRecent,
  offeredWorlds,
  recentWorlds,
} from "./recent.ts";
import { paintingsOf, takeDown } from "./lasting-pictures.ts";
import { standingsKept } from "./standing.ts";
import type { Why } from "./unbuilt.ts";

const parent = process.parentPort;
const toMain = (message: ToMain): void =>
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- Electron ParentPort.postMessage takes a single message argument (not Window.postMessage)
  parent.postMessage(message);

/** The way to the engine that runs right now. */
const wire = createEngineClient((line) =>
  toMain({ type: "engine.send", line }),
);
/** The builder of worlds, which waits for main to bring its process. */
const builder = createBuilderClient();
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

/** Resolves when the engine can be asked, however long that takes. */
const ready = (): Promise<void> => connected.promise;
/** Whom everything here asks. It asks again when the engine ends (`patient.ts`). */
const engine: EngineClient = patient(wire, ready);

/** Runs writes to the recent worlds one at a time, so that none is lost to another. */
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

/** Sends one page the start page's offer: the worlds opened before, and why the last choice could not be opened, if it couldn't. */
async function offerStart(
  port: MessagePortMain,
  failed: Omit<StartOffer, "recent"> = {},
): Promise<void> {
  const recent = await offeredWorlds(engine, (project) =>
    paintingsOf(appData(), project),
  ).catch((error: Error) => {
    // A world can be chosen all the same.
    console.error(`gaia: there are no recent worlds: ${error.message}`);
    return [];
  });
  send(port, { type: "world.start", offer: { recent, ...failed } });
}

/** Stops fetching the page's repository, which could not be reached as it opened. */
let stopCatchingUp = noop;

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

/** Opens the painted world for one page and sends every message to that page's port only. `cloned` is the "owner/repo" of a clone. */
async function paint(
  port: MessagePortMain,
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
    builder,
    tell: (message: ToRenderer): void => send(port, message),
  };
  const source = isExample ? await openExample(exampleFolder(), usual) : usual;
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
    ready,
    root: folder,
    dataDir: appData(),
    project: last?.project,
    opened,
    failed: (why): void => void offerFailed(port, folder, why, github),
  });
  painted = page;
  await page.open();
}

/** Opens the world for one page, or says on the start page why none came. */
async function open(
  port: MessagePortMain,
  folder: string,
  github?: string,
): Promise<void> {
  try {
    await paint(port, folder, github);
  } catch (error) {
    console.error(
      `gaia: could not open ${folder}: ${(error as Error).message}`,
    );
    await offerFailed(port, folder, "build", github);
  }
}

/**
 * Opens a GitHub repository. The engine checks its address with GitHub while the
 * start page still shows, so a bad address is reported there. The wait then shows
 * the clone, or the fetch into an earlier clone, as its first stage.
 */
async function openAddress(
  port: MessagePortMain,
  address: string,
): Promise<void> {
  const started = Date.now();
  try {
    const fetched = await fetchFrom({
      engine,
      notes: wire,
      address,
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
    if (isBehind && port === renderer) {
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
  return existsSync(folder)
    ? open(port, folder)
    : offerStart(port, { gone: folder });
}

/** Takes a world out of the recent ones, with all that hangs of it. */
function forget(folder: string): void {
  void keep(async () => {
    const gone = await forgetRecent(engine, folder);
    if (gone !== undefined) await takeDown(appData(), gone);
  });
}

function handleRendererMessage(
  port: MessagePortMain,
  m: Exclude<FromRenderer, FromPainted>,
): void {
  if (m.type === "world.open") {
    void (root === null ? offerStart(port) : open(port, root));
  } else if (m.type === "world.choose") {
    void choose(port, m.place);
  } else if (m.type === "world.forget") {
    forget(m.root);
  }
}

function attachRendererPort(
  nextRoot: string | null,
  port: MessagePortMain | null,
): void {
  renderer?.close();
  stopCatchingUp();
  painted?.close();
  painted = null;
  root = nextRoot;
  renderer = port;
  rendererGone = new Promise((resolve) => {
    if (port === null) resolve();
    else port.once("close", resolve);
  });
  port?.on("message", (e) => {
    const message = e.data as FromRenderer;
    if (isFromPainted(message)) void painted?.hear(message);
    else handleRendererMessage(port, message);
  });
  port?.start();
  report(status);
}

/** Keeps what the last page said as it went away. */
async function settle(): Promise<void> {
  await rendererGone;
  await standingsKept();
  await keeping;
  toMain({ type: "service.settled" });
}

function attachBuilder(port: MessagePortMain | undefined): void {
  if (port === undefined) throw new Error("The builder came without a port.");
  port.on("message", (event) => builder.receive(event.data as FromBuilder));
  port.start();
  builder.connect((message) => port.postMessage(message));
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
      builder.disconnect(`The builder ${message.reason}.`);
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
