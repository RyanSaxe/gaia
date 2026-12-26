// What a glimpse of the land shows, spot by spot: from its color and how far off it is
// follows where it stands, and from that what it is. Its dye is what it is made of
// (`materials.ts`).

import type { Eye, Part } from "@gaia/draw";
import type { DyedGlimpse } from "../painter.ts";
import { KINDS, MATERIALS, type Seen, type SpotKind } from "./seen.ts";

/** Meters from which on something is as far as the sky. */
const HORIZON = 846;
/** Meters from which on a thing is only a shape in the distance. */
const AFAR = 110;
/** A thing whose spots reach no higher than this over the ground, in meters, is a bed of flowers or a stone. */
const LOW = 1.3;
/** What rises less than this over the ground, in meters and as a share of the distance, belongs to it. */
const FLAT = { least: 0.35, share: 0.022 } as const;

/** A house or a tree that may be seen, and how far it reaches round its middle. */
export interface Standing {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly isHouse: boolean;
}

export interface Surroundings {
  readonly ground: (x: number, z: number) => number;
  readonly standing: readonly Standing[];
}

/** From where a glimpse was taken: the eye, the upright angle of the whole view, its width by its height, and the part of it that was read. */
export interface Glimpsed {
  readonly eye: Eye;
  readonly upright: number;
  readonly form: number;
  readonly part: Part;
  /** How many times farther off one looks from than a person does. All limits lie farther out by that. */
  readonly scale?: number;
}

/** Meters along a side of the squares in which things are looked up. */
const SQUARE = 16;
const squareAt = (i: number, j: number): number => i * 65_536 + j;

/** Gives all things near a place. */
function nearbyIn(
  standing: readonly Standing[],
): (x: number, z: number) => readonly Standing[] {
  const squares = new Map<number, Standing[]>();
  for (const own of standing) {
    // Whatever reaches to within a square's length of a square is near all of it.
    const reach = own.radius + SQUARE;
    const last = Math.floor((own.x + reach) / SQUARE);
    const end = Math.floor((own.z + reach) / SQUARE);
    for (let i = Math.floor((own.x - reach) / SQUARE); i <= last; i++) {
      for (let j = Math.floor((own.z - reach) / SQUARE); j <= end; j++) {
        const at = squareAt(i, j);
        const there = squares.get(at);
        if (there === undefined) squares.set(at, [own]);
        else there.push(own);
      }
    }
  }
  return (x, z) =>
    squares.get(squareAt(Math.floor(x / SQUARE), Math.floor(z / SQUARE))) ?? [];
}

/** Says whether what stands nearest to a place is a house. It is worked out once for every meter of the land. */
function houseAt(
  standing: readonly Standing[],
): (x: number, z: number) => boolean {
  const known = new Map<number, boolean>();
  const nearby = nearbyIn(standing);
  return (x, z) => {
    const key = Math.round(x) * 65_536 + Math.round(z);
    const had = known.get(key);
    if (had !== undefined) return had;
    let [isHouse, nearest] = [false, Infinity];
    for (const own of nearby(x, z)) {
      const away = Math.hypot(own.x - x, own.z - z) - own.radius;
      if (away < nearest) [isHouse, nearest] = [own.isHouse, away];
    }
    known.set(key, isHouse);
    return isHouse;
  };
}

/** The way from the eye through a spot of the whole view, as long as it is when it goes one meter ahead. */
function waysFrom({
  eye: { yaw, pitch },
  upright,
  form,
}: Glimpsed): (u: number, v: number) => readonly [number, number, number] {
  const up = Math.tan(upright / 2);
  const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)];
  const [cp, sp] = [Math.cos(pitch), Math.sin(pitch)];
  return (u, v) => {
    const [a, b] = [(2 * u - 1) * up * form, (1 - 2 * v) * up];
    const ahead = cp - b * sp;
    return [a * cy - ahead * sy, sp + b * cp, -a * sy - ahead * cy];
  };
}

type Color = readonly [red: number, green: number, blue: number];
/** Trodden earth is as red as green, and far from blue. */
const isWay = ([red, green, blue]: Color): boolean =>
  red > green * 0.99 && red > blue * 1.12;

/** What every spot is, told row by row. */
class Telling {
  readonly seen: Required<Seen>;
  readonly #glimpse: DyedGlimpse;
  readonly #from: Glimpsed;
  readonly #ground: Surroundings["ground"];
  readonly #isHouse: (x: number, z: number) => boolean;
  readonly #wayTo: ReturnType<typeof waysFrom>;

  constructor(
    glimpse: DyedGlimpse,
    from: Glimpsed,
    { ground, standing }: Surroundings,
  ) {
    const { width, height, colors, distances } = glimpse;
    const [kinds, materials] = [0, 1].map(
      () => new Uint8Array(width * height),
    ) as [Uint8Array, Uint8Array];
    this.seen = { width, height, colors, kinds, distances, materials };
    this.#glimpse = glimpse;
    this.#from = from;
    this.#ground = ground;
    this.#isHouse = houseAt(standing);
    this.#wayTo = waysFrom(from);
  }

  /** Tells the rows from `first` to `end`. */
  tell(first: number, end: number): void {
    const { width, kinds, materials } = this.seen;
    for (let spot = first * width; spot < end * width; spot++) {
      const kind = this.#kindOf(spot);
      kinds[spot] = KINDS.indexOf(kind);
      const dye = this.#glimpse.dyes[spot] as number;
      materials[spot] = kind === "air" ? MATERIALS.indexOf("other") : dye;
    }
  }

  #kindOf(spot: number): SpotKind {
    const { width, height, colors, distances } = this.#glimpse;
    const { eye, part, scale = 1 } = this.#from;
    const far = distances[spot] as number;
    if (far > HORIZON * scale) return "air";
    const across = ((spot % width) + 0.5) / width;
    const down = (Math.floor(spot / width) + 0.5) / height;
    const [dx, dy, dz] = this.#wayTo(
      part.left + across * (part.right - part.left),
      part.top + down * (part.bottom - part.top),
    );
    const [ex, ey, ez] = eye.at;
    const [x, y, z] = [ex + dx * far, ey + dy * far, ez + dz * far];
    const over = y - this.#ground(x, z);
    if (over < Math.max(FLAT.least, (far * FLAT.share) / scale)) {
      const [r, g, b] = colors.subarray(spot * 3, spot * 3 + 3);
      return isWay([r, g, b] as unknown as Color) ? "way" : "ground";
    }
    if (far > AFAR * scale) return "afar";
    if (this.#isHouse(x, z)) return "house";
    return over < LOW ? "beds" : "tree";
  }
}

export function seenIn(
  glimpse: DyedGlimpse,
  from: Glimpsed,
  surroundings: Surroundings,
): Seen {
  const telling = new Telling(glimpse, from, surroundings);
  telling.tell(0, glimpse.height);
  return telling.seen;
}

/** Rows of spots that are told at once, in about a millisecond. */
const ROWS = 8;
/** The same a few rows at a time, for a page whose pictures must not be late meanwhile. */
export async function seenSlowly(
  glimpse: DyedGlimpse,
  from: Glimpsed,
  {
    surroundings,
    pause,
  }: { surroundings: Surroundings; pause: () => Promise<void> },
): Promise<Required<Seen>> {
  const { height } = glimpse;
  const telling = new Telling(glimpse, from, surroundings);
  for (let row = 0; row < height; row += ROWS) {
    telling.tell(row, Math.min(height, row + ROWS));
    await pause();
  }
  return telling.seen;
}
