// The page of the painted world. It asks the world
// service for the world, loads it once the builder has made it, and lets a person walk
// through it.

import { NoChip, contextOf, prepared } from "@gaia/draw";
import type { LandRecord } from "../../builder/records.ts";
import type { PaintedWorld } from "../../world-service/protocol.ts";
import { type WorldService, worldService } from "../service.ts";
import { type Checks, type Opened, checksOf } from "./checks.ts";
import { offerKey } from "./key.ts";
import LoadWorker from "./load.ts?worker";
import { coverOf } from "./arrive/cover.ts";
import { Painter as Artist } from "./arrive/painter.ts";
import { frameIn } from "./arrive/room/form.ts";
import { CodeBoard } from "./board/code-board.ts";
import { Library } from "./board/code/library.ts";
import CodeWorker from "./board/code/worker.ts?worker";
import { bringBoards } from "./board/layer.ts";
import { CodePortraitStudio } from "./board/portrait/studio.ts";
import { Change, type Readied } from "./change.ts";
import { CHIP_SAYS, Chip } from "./chip.ts";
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
import { mountTouchControls } from "./person/touch-controls.ts";
import { HeldKeys } from "./easel/held.ts";
import { Owner, type Place as EaselPlace } from "./easel/owner.ts";
import { WoodenEasel } from "./easel/wood/easel.ts";
import type { Place } from "./person/person.ts";
import { clearLeftBehind } from "./left-behind.ts";
import { LENS, Stroll, hourOf } from "./stroll.ts";
import { Obstacles, Underfoot } from "./walk/underfoot.ts";
import { BrokenWorld, type Pace, pausing } from "./world/opening.ts";
import type { Next } from "./world/next.ts";
import { beginsAt, tellStanding } from "./standing.ts";
import { StartRoom } from "./start/start-room.ts";
import { Reader } from "./world/reader.ts";
import { type Heard, heardIn, placesIn } from "./heard.ts";

/** Milliseconds of loading between two pictures while the world opens. */
const TURN = 8;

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

async function hangBoards(
  owner: Owner,
  maps: HungMaps,
  portraits: CodePortraitStudio,
): Promise<void> {
  const { nameOf, folders } = maps;
  const boards = await bringBoards();
  owner.plug("code", new CodeBoard(code, nameOf, boards, portraits));
  owner.plug("search", new SearchBoard(code, nameOf, boards, folders));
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
  last: Targets,
): Promise<
  Pick<Loaded, "obstacles" | "sizes"> & { readonly targets: Target[] }
> {
  const obstacles = new Obstacles();
  const sizes = new Targets();
  const pause = pausing(pace);
  for (const { record, isComing } of next.records()) {
    if (isComing) {
      obstacles.take(record);
      const taking = sizes.taking(record);
      while (taking.next().done !== true) await pause();
    } else {
      obstacles.carry(record, ground.obstacles);
      sizes.carry(record, last);
    }
    await pause();
  }
  obstacles.place(next.land);
  return { obstacles, sizes, targets: sizes.all(next.land) };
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
    startRoom: (asks): StartRoom =>
      new StartRoom({
        into: document.body,
        asks,
        hour: hourOf(new Date()),
        isCalm,
      }),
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
  const shown = (world: string): void =>
    service.send({ type: "world.shown", world });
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
  let { sizes } = given.painted;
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
    code,
  });
  const change = new Change(given.world.world, {
    painter,
    ready: async (next, built): Promise<Readied> => {
      const [known, places] = await Promise.all([
        readied(next, ground, sizes),
        placesIn(built.files.land, (file) => reader.records(file)),
      ]);
      return {
        settle: (): void => {
          sizes = known.sizes;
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
    shown,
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
  const leaving = await entrance.open(
    start,
    (opening) => land.look(start, opening),
    (pose) => person.leapThroughPortal(pose),
  );
  stroll.setEntering(true);
  stroll.begin();
  heard.enter();
  const held = await entrance.away(leaving);
  stroll.setEntering(false);
  tellStanding(service, () => person.place);
  keepLastView({
    hasKept: entrance.hasRemembered,
    where: () =>
      stroll.isWalking && !document.hidden ? person.place : undefined,
    take: (isStill) => {
      const window = { width: innerWidth, height: innerHeight };
      const frame = frameIn(window, LENS.upright);
      return land.remember(here(), frame, isStill);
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
  // From now on nobody waits, and the service may read the code.
  shown(given.world.world);
  listen({ canvas, owner, person, keys });
  mountTouchControls({ owner, person });
  land.hold(false, held);
  const maps = new HungMaps(
    { painter, easel, owner, person, cover, land },
    { built: given.world, targets },
  );
  const portraits = new CodePortraitStudio({
    painter,
    hour: (): number => stroll.hour,
    light: (): readonly [number, number, number] => [1, 1, 1],
    isCalm,
  });
  hangBoards(owner, maps, portraits)
    .then(() => {
      setTimeout(() => portraits.warm(), 400);
    })
    .catch((error: Error) => {
      console.error(`gaia: there are no boards: ${error.message}`);
    });
  given.follow((next) => change.offer(next));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) change.unseen();
  });
  return {
    gl,
    painter,
    stroll,
    owner,
    ground,
    settle: (): void => leaving.finish(),
  };
}

clearLeftBehind();
const canvas = document.querySelector("canvas") as HTMLCanvasElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const isCalm = (): boolean => calm.matches;
/** The one painter, for every way into a world and for all jumps. */
const artist = new Artist();
const chip = new Chip({
  kept: sessionStorage,
  now: (): number => Date.now(),
  reload: (): void => window.location.reload(),
});
canvas.addEventListener("webglcontextlost", () => chip.lost());
const world = chip.hasGivenUp
  ? Promise.reject<Opened>(new Error(CHIP_SAYS.stops))
  : opened(canvas);
/** What somebody reads who can't see a world. The error itself is for the log. */
function sentenceFor(error: Error): string {
  if (chip.hasGivenUp) return CHIP_SAYS.stops;
  if (error instanceof NoChip) return CHIP_SAYS.none;
  return "This world can't be opened. Closing Gaia and opening it again may help.";
}
world.catch((error: Error) => {
  // Without the chip anything may fail. The page is about to load again.
  if (canvas.getContext("webgl2")?.isContextLost() === true) return;
  console.error(`gaia: the world can't be opened: ${error.message}`);
  canvas.replaceWith(sentenceFor(error));
});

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
  ...checksOf(canvas, world),
} satisfies Checks);
