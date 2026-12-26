// The page of the painted world, behind `GAIA_WORLD=painted`. It asks the world
// service for the world, loads it once the builder has made it, and lets a person walk
// through it.

import { cameraOf, contextOf } from "@gaia/draw";
import { Day } from "@gaia/palettes";
import type { PaintedWorld } from "../../world-service/protocol.ts";
import { worldService } from "../service.ts";
import { offerKey } from "./key.ts";
import LoadWorker from "./load.ts?worker";
import { Library } from "./board/code/library.ts";
import CodeWorker from "./board/code/worker.ts?worker";
import { rest } from "./beat/rest.ts";
import { Guide } from "./go/guide.ts";
import { Targets } from "./go/targets.ts";
import { Painter } from "./painter.ts";
import { listen } from "./person/hands.ts";
import { HeldKeys } from "./easel/held.ts";
import type { Place } from "./person/person.ts";
import { LENS, Stroll } from "./stroll.ts";
import { Obstacles, Underfoot } from "./walk/underfoot.ts";
import type { Pace } from "./world/opening.ts";
import { Reader } from "./world/reader.ts";

/** Milliseconds of loading between two pictures while the world opens, and while a check waits for a place. */
const TURN = 8;
const WAITING = 20;

/** The share of the world's pieces that are made, and of its files that are on the chip after the first, from 0 to 1. */
let made = 0;
let loaded = 0;

/** The code that stands in the world, for the boards. */
const code = new Library(new CodeWorker());

function built(): Promise<PaintedWorld> {
  const service = worldService();
  if (service === null) {
    throw new Error("The painted world opens in the app only.");
  }
  offerKey(service);
  return new Promise((resolve, reject) => {
    service.on((message) => {
      if (message.type === "world.building") {
        made = message.done / message.total;
      }
      if (message.type === "world.built") resolve(message.world);
      if (message.type === "world.code") code.bring(message.code);
      if (message.type === "world.codeless") code.bringNone(message.message);
      if (message.type === "world.start") {
        reject(
          new Error("No codebase is open. Choose one with File > Open Folder."),
        );
      }
      if (message.type === "world.failed") reject(new Error(message.message));
    });
    service.send({ type: "world.open" });
  });
}

const pace: Pace = {
  turn: TURN,
  clock: () => performance.now(),
  rest,
};

interface Opened {
  readonly painter: Painter;
  readonly stroll: Stroll;
}

async function opened(canvas: HTMLCanvasElement): Promise<Opened> {
  const { files } = await built();
  const gl = contextOf(canvas);
  const reader = new Reader(
    () => new LoadWorker(),
    navigator.hardwareConcurrency,
  );
  const obstacles = new Obstacles();
  const sizes = new Targets();
  const painter = await Painter.open(gl, {
    sky: await reader.sky(files.sky),
    files: files.land,
    read: (address, stretch) => reader.records(address, stretch),
    met: (record) => {
      obstacles.take(record);
      sizes.take(record);
    },
    pace,
    progress: (share) => {
      loaded = share;
    },
    // What was there stays, and near things are only drawn coarser.
    broken: (): void => {},
  });
  const { land, world } = painter;
  obstacles.place(world.land.things);
  const keys = new HeldKeys();
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const ground = new Underfoot(land, world.heights, obstacles);
  const stroll = new Stroll({
    gl,
    canvas,
    painter,
    ground,
    keys,
    isCalm: (): boolean => calm.matches,
  });
  await stroll.arrive(world.land.start);
  const { person } = stroll;
  const targets = sizes.all(world.land);
  const guide = new Guide(person, ground, { land: world.land, targets });
  listen(
    canvas,
    { person, keys },
    {
      once: (spot) => guide.touch(stroll.camera, spot),
      twice: () => guide.hurry(),
    },
  );
  // The world takes a second or two to load again. Nothing else can bring back what the chip has lost.
  canvas.addEventListener("webglcontextlost", () => window.location.reload());
  return { painter, stroll };
}

/** Where a picture is taken from. */
interface Pose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly hour: number;
  /** Seconds that the clouds have been on their way, and that leaves and water have moved. */
  readonly wind: number;
  readonly time: number;
  readonly width: number;
  readonly height: number;
  readonly fine: number;
}

async function shown(
  canvas: HTMLCanvasElement,
  { painter, stroll }: Opened,
  pose: Pose,
): Promise<number> {
  const { x, y, z, yaw, pitch, hour, wind, time, width, height, fine } = pose;
  stroll.leave();
  if (!(await painter.world.ready({ x, z }, WAITING))) {
    throw new Error("Another place was asked for meanwhile.");
  }
  const camera = cameraOf(
    { at: [x, y, z], yaw, pitch },
    { ...LENS, width, height, fine },
    painter.film.isTurned,
  );
  [canvas.width, canvas.height] = [width, height];
  const moment = new Day(hour, { isPinned: true });
  moment.advance(wind);
  const from = performance.now();
  painter.paintAlone({ camera, moment, time }, { target: null, width, height });
  return performance.now() - from;
}

const canvas = document.querySelector("canvas") as HTMLCanvasElement;
const world = opened(canvas);
world.catch((error: Error) => {
  canvas.replaceWith(error.message);
});

/** What scripted checks ask of the page. */
interface Checks {
  readonly made: () => number;
  readonly loaded: () => number;
  readonly code: Library;
  /** Resolves once somebody can walk, and rejects when the world can't be built or loaded. */
  readonly ready: Promise<void>;
  /** Ends the walk, paints one picture, and says how many milliseconds the page was busy with it. */
  readonly shown: (pose: Pose) => Promise<number>;
  /** Sets the person down somewhere once all is there. */
  readonly arrive: (place: Place) => Promise<boolean>;
  /** Holds the clock at an hour. */
  readonly holdAt: (hour: number | undefined) => Promise<void>;
  /** Where the person stands and looks, and how many pictures were painted so far. */
  readonly where: () => Promise<Place & { readonly painted: number }>;
}

declare global {
  interface Window {
    __painted: Checks;
  }
}
const ready = world.then(() => {});
ready.catch(() => {});
Reflect.set(window, "__painted", {
  made: (): number => made,
  loaded: (): number => loaded,
  code,
  ready,
  shown: async (pose): Promise<number> => shown(canvas, await world, pose),
  arrive: async (place): Promise<boolean> => (await world).stroll.arrive(place),
  holdAt: async (hour): Promise<void> => (await world).stroll.holdAt(hour),
  where: async (): ReturnType<Checks["where"]> => {
    const { person, painted } = (await world).stroll;
    const { at, yaw, pitch } = person.eye;
    return { x: at[0], z: at[2], yaw, pitch, painted };
  },
} satisfies Checks);
