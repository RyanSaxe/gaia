// The page of the painted world, behind `GAIA_WORLD=painted`. It asks the world
// service for the world, loads it once the builder has made it, and lets a person walk
// through it.

import { cameraOf, contextOf, prepared } from "@gaia/draw";
import { Day } from "@gaia/palettes";
import type { LandRecord } from "../../builder/records.ts";
import type { PaintedWorld } from "../../world-service/protocol.ts";
import { type WorldService, worldService } from "../service.ts";
import { offerKey } from "./key.ts";
import LoadWorker from "./load.ts?worker";
import { coverOf } from "./arrive/cover.ts";
import { Painter as Artist } from "./arrive/painter.ts";
import { frameIn } from "./arrive/room/form.ts";
import type { NameOf } from "./board/called.ts";
import { CodeBoard } from "./board/code-board.ts";
import { Library } from "./board/code/library.ts";
import CodeWorker from "./board/code/worker.ts?worker";
import { bringBoards } from "./board/layer.ts";
import { Change, type Readied } from "./change.ts";
import { SearchBoard } from "./board/search-board.ts";
import { rest } from "./beat/rest.ts";
import { Before } from "./before.ts";
import { Entrance } from "./entrance.ts";
import { keepLastView } from "./last-view.ts";
import { openGiven } from "./given.ts";
import { HungMaps } from "./hung-maps.ts";
import { Guide } from "./go/guide.ts";
import { Targets } from "./go/targets.ts";
import type { Target } from "./go/pick.ts";
import { OpenedLand } from "./opened-land.ts";
import { Painter } from "./painter.ts";
import { listen } from "./person/hands.ts";
import { HeldKeys } from "./easel/held.ts";
import { Owner, type Place as EaselPlace } from "./easel/owner.ts";
import { WoodenEasel } from "./easel/wood/easel.ts";
import type { Place } from "./person/person.ts";
import { LENS, Stroll, hourOf } from "./stroll.ts";
import { Obstacles, Underfoot } from "./walk/underfoot.ts";
import { BrokenWorld, type Pace, pausing } from "./world/opening.ts";
import type { Next } from "./world/next.ts";
import { beginsAt, tellStanding } from "./standing.ts";
import { PlainStart } from "./start/plain.ts";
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

async function hangBoards(owner: Owner, nameOf: NameOf): Promise<void> {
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
  readonly painter: Painter;
  readonly obstacles: Obstacles;
  readonly sizes: Targets;
  readonly heard: Heard;
  readonly reader: Reader;
}

async function load(
  gl: WebGL2RenderingContext,
  built: PaintedWorld,
  {
    broken,
    progress,
  }: {
    readonly broken: (error: BrokenWorld) => void;
    /** Hears how much of it is loaded. */
    readonly progress: (share: number) => void;
  },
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
      progress(share);
    },
    broken,
  });
  obstacles.place(painter.world.land);
  const places = await placesIn(files.land, (file) => reader.records(file));
  const heard = heardIn(places, painter.gusts, sky.seed);
  return { painter, obstacles, sizes, heard, reader };
}

/** What is made of a world for whoever walks in it. */
interface Known {
  readonly ground: Underfoot;
  readonly targets: readonly Target[];
}
function knownOf({ painter, obstacles, sizes }: Loaded): Known {
  const { land, world, floor } = painter;
  return {
    ground: new Underfoot(land, floor, obstacles),
    targets: sizes.all(world.land),
  };
}

/** What the page looks up in a world that was read while somebody walks in another, made little by little. */
async function readied(
  next: Next,
  ground: Underfoot,
): Promise<{ readonly obstacles: Obstacles; readonly targets: Target[] }> {
  const obstacles = new Obstacles();
  const sizes = new Targets();
  const pause = pausing(pace);
  for (const { record, isComing } of next.records()) {
    if (isComing) obstacles.take(record);
    else obstacles.carry(record, ground.obstacles);
    sizes.take(record);
    await pause();
  }
  obstacles.place(next.land);
  return { obstacles, targets: sizes.all(next.land) };
}

async function opened(canvas: HTMLCanvasElement): Promise<Opened> {
  const service = connected();
  const comeIn = (): Entrance =>
    new Entrance({
      painter: artist,
      hour: hourOf(new Date()),
      isCalm,
      service,
    });
  let entrance: Entrance | undefined;
  const before = new Before({
    service,
    // Whoever chooses another world on the start page waits anew.
    waitingRoom: (): Entrance => (entrance = comeIn()),
    startRoom: (asks): PlainStart => new PlainStart(document.body, asks),
  });
  try {
    return await entered(canvas, service, () => entrance ?? comeIn());
  } finally {
    before.over();
  }
}

async function entered(
  canvas: HTMLCanvasElement,
  service: WorldService,
  entranceNow: () => Entrance,
): Promise<Opened> {
  const gl = contextOf(canvas);
  const broken = (error: BrokenWorld): void =>
    service.send({ type: "world.broken", file: error.file, isShown: true });
  const given = await openGiven(service, {
    load: (world) =>
      load(gl, world, {
        broken,
        progress: (share) => entranceNow().loading(share),
      }),
  });
  const { painter, heard, reader } = given.painted;
  const { world } = painter;
  const { ground, targets } = knownOf(given.painted);
  const keys = new HeldKeys();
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
  const guideIn = (record: LandRecord, among: readonly Target[]): Guide =>
    new Guide(person, ground, { land: record, targets: among });
  const easel = new WoodenEasel({ gl, lens: (): number => LENS.upright });
  const land = new OpenedLand({
    canvas,
    record: world.land,
    stroll,
    guide: guideIn(world.land, targets),
    ground,
    targets,
    change: (): Change => change,
    keys,
    isCalm,
    silence: heard.silence,
  });
  const change = new Change(given.world.world, {
    painter,
    ready: async (next, built): Promise<Readied> => {
      const [known, places] = await Promise.all([
        readied(next, ground),
        placesIn(built.files.land, (file) => reader.records(file)),
      ]);
      return {
        settle: (): void => {
          ground.turnTo(painter.land, known.obstacles);
          person.settle(next.land.start);
          land.turnTo({
            record: next.land,
            guide: guideIn(next.land, known.targets),
            targets: known.targets,
          });
          maps.follow({ built, targets: known.targets });
          if (places) heard.turnTo(places);
        },
      };
    },
    broken,
    here: (): Place => person.place,
    isHidden: (): boolean => document.hidden,
    shown: (name): void => service.send({ type: "world.shown", world: name }),
    clock: pace.clock,
    rest,
  });
  const cover = coverOf(
    {
      canvas,
      opening: () => easel.opening(),
      lantern: (light) => easel.lantern(light),
    },
    artist,
  );
  const owner = new Owner({ land, easel, cover });
  const entrance = entranceNow();
  const last = entrance.beginning(given.world.standing);
  await Promise.all([
    stroll.arrive(beginsAt(ground, world.land.start, last)),
    prepared(easel.programs),
  ]);
  // Nobody sees the land yet, and he needs the chip.
  stroll.leave();
  const here = (): EaselPlace => {
    const { at, yaw, pitch } = person.eye;
    return { x: at[0], y: at[1], z: at[2], yaw, pitch };
  };
  const start = here();
  const leaving = await entrance.open(start, (opening) =>
    land.look(start, opening),
  );
  stroll.begin();
  heard.enter();
  const held = await entrance.away(leaving);
  tellStanding(service, () => person.place);
  keepLastView({
    where: () =>
      stroll.isWalking && !document.hidden ? person.place : undefined,
    take: async () => {
      const window = { width: innerWidth, height: innerHeight };
      const frame = frameIn(window, LENS.upright);
      return { frame, looks: await land.remember(here(), frame) };
    },
    keep: (bytes) => {
      const { world: name } = given.world;
      service.send({
        type: "world.picture",
        world: name,
        name: "lastview",
        bytes,
      });
    },
  });
  stroll.open(owner);
  listen({ canvas, owner, person, keys });
  land.hold(false, held);
  const maps = new HungMaps(
    { painter, easel, owner, person, cover, land },
    { built: given.world, targets },
  );
  hangBoards(owner, maps.nameOf).catch((error: Error) => {
    console.error(`gaia: there are no boards: ${error.message}`);
  });
  given.follow((next) => change.offer(next));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) change.unseen();
  });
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
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const isCalm = (): boolean => calm.matches;
/** The one painter, for every way into a world and for all jumps. */
const artist = new Artist();
const world = opened(canvas);
world.catch((error: Error) => canvas.replaceWith(error.message));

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
