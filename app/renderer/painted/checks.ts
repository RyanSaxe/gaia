// What scripted checks ask of the page of the painted world, as `window.__painted`.

import { type Sheet, cameraOf } from "@gaia/draw";
import { Day } from "@gaia/palettes";
import { rest } from "./beat/rest.ts";
import type { Library } from "./board/code/library.ts";
import type { Owner, State } from "./easel/owner.ts";
import type { Painter, Shot } from "./painter.ts";
import type { Place } from "./person/person.ts";
import { LENS, type Stroll } from "./stroll.ts";
import type { Underfoot } from "./walk/underfoot.ts";

/** Milliseconds of loading between two pictures while a check waits for a place. */
const WAITING = 20;
/** Somebody who goes on needs so many meters around them, and that is asked for each half meter. */
const ROOM = 0.7;
const PACE = 0.5;
/** A picture is told as the mean colors of so many squares. */
const SQUARES = { columns: 40, rows: 25 } as const;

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

/** Red, green and blue of each square, row by row from the upper left. */
export interface Squares {
  readonly columns: number;
  readonly rows: number;
  readonly colors: readonly number[];
}

export interface Checks {
  readonly made: () => number;
  readonly loaded: () => number;
  readonly code: Library;
  /** Resolves once somebody can walk, and rejects when the world can't be built or loaded. */
  readonly ready: Promise<void>;
  /** Ends the walk, paints one picture, and says how many milliseconds the page was busy with it. */
  readonly shown: (pose: Pose) => Promise<number>;
  /** Ends the walk and paints the next picture of one from here, with all that is loaded there. */
  readonly stepped: (pose: Pose) => Promise<Squares>;
  /** The picture on the canvas right now, as the address of an image. */
  readonly picture: () => string;
  /** Sets the person down somewhere once all is there. */
  readonly arrive: (place: Place) => Promise<boolean>;
  /** Holds the clock at an hour. */
  readonly holdAt: (hour: number | undefined) => Promise<void>;
  /** Where the person stands and looks, and how many pictures were painted so far. */
  readonly where: () => Promise<Place & { readonly painted: number }>;
  /** Whether somebody walks, or what they have opened. */
  readonly state: () => Promise<State>;
  /** Where one arrives, and the middle of every building. */
  readonly places: () => Promise<{
    readonly start: Place;
    readonly buildings: readonly Pick<Place, "x" | "z">[];
  }>;
  /** Up to how many meters somebody at a place can go straight on until something stands within reach. */
  readonly free: (from: Place, most: number) => Promise<number>;
  /** How high the ground lies. */
  readonly floor: (x: number, z: number) => Promise<number>;
}

export interface Opened {
  readonly gl: WebGL2RenderingContext;
  readonly painter: Painter;
  readonly stroll: Stroll;
  readonly owner: Owner;
  readonly ground: Pick<Underfoot, "isEmpty">;
  /** Immediately finishes any still-fading load or easel overlay before taking a scripted frame. */
  readonly settle?: () => void;
}

function squaresOf({ gl }: Opened, { width, height }: Pose): Squares {
  const pixels = new Uint8Array(width * height * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  const { columns, rows } = SQUARES;
  const sums = new Float64Array(columns * rows * 3);
  for (let i = 0; i < pixels.length; i += 4) {
    const x = (i / 4) % width;
    const y = height - 1 - Math.floor(i / 4 / width);
    const column = Math.floor((x * columns) / width);
    const to = (Math.floor((y * rows) / height) * columns + column) * 3;
    for (let c = 0; c < 3; c++) {
      sums[to + c] = (sums[to + c] as number) + (pixels[i + c] as number);
    }
  }
  const share = (columns * rows) / (width * height);
  return { ...SQUARES, colors: Array.from(sums, (sum) => sum * share) };
}

const sheetOf = ({ width, height }: Pose): Sheet => ({
  target: null,
  width,
  height,
});

/** Waits for a place, and gives what is needed to paint a picture there. */
async function shotFrom(
  canvas: HTMLCanvasElement,
  { painter, stroll, owner, settle }: Opened,
  pose: Pose,
): Promise<Shot> {
  const { x, y, z, yaw, pitch, hour, wind, time, width, height, fine } = pose;
  settle?.();
  owner.settle();
  stroll.leave();
  if (!(await painter.world.ready({ x, z }, WAITING))) {
    throw new Error("Another place was asked for meanwhile.");
  }
  const camera = cameraOf(
    { at: [x, y, z], yaw, pitch },
    { ...LENS, width, height, fine },
    painter.film.isTurned,
  );
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const moment = new Day(hour, { isPinned: true });
  moment.advance(wind);
  return { camera, moment, time };
}

/** The checks that need an open world. */
export function checksOf(
  canvas: HTMLCanvasElement,
  world: Promise<Opened>,
): Omit<Checks, "code" | "loaded" | "made" | "ready"> {
  return {
    shown: async (pose): Promise<number> => {
      const opened = await world;
      const shot = await shotFrom(canvas, opened, pose);
      const from = performance.now();
      opened.painter.paintAlone(shot, sheetOf(pose));
      return performance.now() - from;
    },
    stepped: async (pose): Promise<Squares> => {
      const opened = await world;
      const shot = await shotFrom(canvas, opened, pose);
      opened.painter.paint(shot, 0, sheetOf(pose));
      return squaresOf(opened, pose);
    },
    picture: () => canvas.toDataURL(),
    arrive: async (place): Promise<boolean> =>
      (await world).stroll.arrive(place),
    holdAt: async (hour): Promise<void> => (await world).stroll.holdAt(hour),
    where: async (): ReturnType<Checks["where"]> => {
      const { person, painted } = (await world).stroll;
      const { at, yaw, pitch } = person.eye;
      return { x: at[0], z: at[2], yaw, pitch, painted };
    },
    state: async (): Promise<State> => (await world).owner.is,
    places: async (): ReturnType<Checks["places"]> => {
      const { start, things } = (await world).painter.world.land;
      const buildings = things
        .filter(({ build }) => /^(?:home|landmark|working|civic)\b/.test(build))
        .map(({ stand }) => ({ x: stand.at[0], z: stand.at[2] }));
      return { start, buildings };
    },
    free: async ({ x, z, yaw }, most): Promise<number> => {
      const { ground } = await world;
      for (let far = 0; far < most; far += PACE) {
        const at = [x - Math.sin(yaw) * far, z - Math.cos(yaw) * far] as const;
        let isEmpty = ground.isEmpty(...at, ROOM);
        while (isEmpty === undefined) {
          await rest();
          isEmpty = ground.isEmpty(...at, ROOM);
        }
        if (!isEmpty) return far;
      }
      return most;
    },
    floor: async (x, z): Promise<number> => (await world).painter.floor(x, z),
  };
}
