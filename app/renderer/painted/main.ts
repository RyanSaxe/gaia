// The page of the painted world, behind `GAIA_WORLD=painted`. It asks the world
// service for the world, loads it once the builder has made it, and lets a person walk
// through it.

import { cameraOf, contextOf, prepared } from "@gaia/draw";
import { Day } from "@gaia/palettes";
import type { PaintedWorld } from "../../world-service/protocol.ts";
import { type WorldService, worldService } from "../service.ts";
import { offerKey } from "./key.ts";
import LoadWorker from "./load.ts?worker";
import { Room } from "./arrive/room/room.ts";
import { namesIn } from "./board/called.ts";
import { CodeBoard } from "./board/code-board.ts";
import { Library } from "./board/code/library.ts";
import CodeWorker from "./board/code/worker.ts?worker";
import { bringBoards } from "./board/layer.ts";
import { SearchBoard } from "./board/search-board.ts";
import { rest } from "./beat/rest.ts";
import { openGiven } from "./given.ts";
import { hangMaps } from "./hang-maps.ts";
import { Guide } from "./go/guide.ts";
import { Targets } from "./go/targets.ts";
import type { Target } from "./go/pick.ts";
import { OpenedLand } from "./opened-land.ts";
import { Painter } from "./painter.ts";
import { listen } from "./person/hands.ts";
import { HeldKeys } from "./easel/held.ts";
import { type Cover, type Leaving, Owner } from "./easel/owner.ts";
import { WoodenEasel } from "./easel/wood/easel.ts";
import type { Place } from "./person/person.ts";
import { LENS, Stroll, hourOf } from "./stroll.ts";
import { Obstacles, Underfoot } from "./walk/underfoot.ts";
import { BrokenWorld, type Pace } from "./world/opening.ts";
import { Reader } from "./world/reader.ts";
import { type Heard, heardIn, placesIn } from "./heard.ts";

/** Milliseconds of loading between two pictures while the world opens, and while a check waits for a place. */
const TURN = 8;
const WAITING = 20;

/** The share of the world's pieces that are made, and of its files that are on the chip after the first, from 0 to 1. */
let made = 0;
let loaded = 0;

/** The code that stands in the world, for the boards. */
const code = new Library(new CodeWorker());

/** The way to the world service, which also tells how far the world is and brings its code. */
function connected(): WorldService {
  const service = worldService();
  if (service === null) {
    throw new Error("The painted world opens in the app only.");
  }
  offerKey(service);
  service.on((message) => {
    if (message.type === "world.building") made = message.done / message.total;
    if (message.type === "world.code") code.bring(message.code);
    if (message.type === "world.codeless") code.bringNone(message.message);
  });
  return service;
}

const pace: Pace = {
  turn: TURN,
  clock: () => performance.now(),
  rest,
};

/** Until there is a painter, one simply stands where one wanted to go. */
const NO_PAINTER: Cover = {
  isDry: true,
  ready: () => {},
  hurry: () => {},
  drop: () => {},
  leave: (): Leaving => ({
    isAway: true,
    hurry: (): void => {},
    finish: (): void => {},
  }),
};

async function hangBoards(
  owner: Owner,
  nameOf: Known["nameOf"],
): Promise<void> {
  const boards = await bringBoards();
  owner.plug("code", new CodeBoard(code, nameOf, boards));
  owner.plug("search", new SearchBoard(code, nameOf, boards));
}

interface Opened {
  readonly painter: Painter;
  readonly stroll: Stroll;
}

/** A world that is on the chip, and what of it the page itself has to know. */
interface Loaded {
  readonly built: PaintedWorld;
  readonly painter: Painter;
  readonly obstacles: Obstacles;
  readonly sizes: Targets;
  readonly heard: Heard;
}

async function load(
  gl: WebGL2RenderingContext,
  built: PaintedWorld,
  broken: (error: BrokenWorld) => void,
): Promise<Loaded> {
  const { files } = built;
  const reader = new Reader(
    () => new LoadWorker(),
    navigator.hardwareConcurrency,
  );
  const obstacles = new Obstacles();
  const sizes = new Targets();
  const sky = await reader.sky(files.sky).catch((error: unknown) => {
    throw new BrokenWorld(files.sky, error);
  });
  const painter = await Painter.open(gl, {
    sky,
    files: files.land,
    read: (address, stretches) => reader.records(address, stretches),
    met: (record) => {
      obstacles.take(record);
      sizes.take(record);
    },
    pace,
    progress: (share) => {
      loaded = share;
    },
    broken,
  });
  obstacles.place(painter.world.land.things);
  const places = await placesIn(files.land, (file) => reader.records(file));
  const heard = heardIn(places, painter.gusts, sky.seed);
  return { built, painter, obstacles, sizes, heard };
}

/** What is made of a world for whoever walks in it. */
interface Known {
  readonly ground: Underfoot;
  readonly targets: readonly Target[];
  readonly nameOf: ReturnType<typeof namesIn>;
}
function knownOf({ painter, obstacles, sizes }: Loaded): Known {
  const { land, world, floor } = painter;
  return {
    ground: new Underfoot(land, floor, obstacles),
    targets: sizes.all(world.land),
    nameOf: namesIn(world.land.plan),
  };
}

async function opened(canvas: HTMLCanvasElement): Promise<Opened> {
  const gl = contextOf(canvas);
  const given = await openGiven(connected(), {
    load: (world, broken) => load(gl, world, broken),
    mended: ({ painter: { world } }): void => world.mend(),
  });
  const { built, painter, heard } = given;
  const { world } = painter;
  const { ground, targets, nameOf } = knownOf(given);
  const keys = new HeldKeys();
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const isCalm = (): boolean => calm.matches;
  const stroll = new Stroll({
    gl,
    canvas,
    painter,
    ground,
    keys,
    isCalm,
    heard: heard.frame,
  });
  const { person } = stroll;
  const guide = new Guide(person, ground, { land: world.land, targets });
  const easel = new WoodenEasel({ gl, lens: (): number => LENS.upright });
  const owner = new Owner({
    land: new OpenedLand({
      canvas,
      record: world.land,
      stroll,
      guide,
      ground,
      targets,
      keys,
      isCalm,
      silence: heard.silence,
    }),
    easel,
    cover: (): Cover => NO_PAINTER,
  });
  await Promise.all([
    stroll.arrive(world.land.start),
    prepared(easel.programs),
  ]);
  heard.enter();
  stroll.open(owner);
  listen({ canvas, owner, person, keys });
  hangBoards(owner, nameOf).catch((error: Error) => {
    console.error(`gaia: there are no boards: ${error.message}`);
  });
  hangMaps({ built, painter, targets, nameOf, easel, owner, person });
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
/** Before a world is there one stands in the painter's room. */
const room = new Room({ into: document.body, hour: hourOf(new Date()) });
const world = opened(canvas);
world.then(
  () => room.leave(),
  (error: Error) => {
    room.leave();
    canvas.replaceWith(error.message);
  },
);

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
