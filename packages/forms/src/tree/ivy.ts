// Ivy: vines that climb the bark from a few roots, wander, part and hang. A leaf
// keeps its own small size however stout the trunk is, so on a great one there is
// bark to see between the vines. Below the leaves lies the soft shade that they
// throw into one another.

import {
  TAU,
  type Vec3,
  add,
  along,
  dot,
  drawsFrom,
  fbm,
  lerp,
  mix,
  noise,
  scale,
  smooth,
} from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { type Limb, limbOf } from "../limb.ts";
import { vertexOf } from "../mesh.ts";
import { R, SUN } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { type Growth, atHeight, timber } from "./growth.ts";
import { IVY, ivyPatch, ivyWide } from "./patches.ts";

/** Meters from one place on a vine to the next. */
const STEP = 0.07;

interface Place {
  readonly p: Vec3;
  readonly n: Vec3;
}

interface Vine {
  readonly places: readonly Place[];
  readonly wide: number;
  /** Whether it hangs in the air. */
  readonly isFree: boolean;
}

/** The skin of a trunk by height and turn, for whatever climbs it. */
class Skin {
  readonly #limb: Limb;
  readonly #middles: readonly Vec3[];

  constructor(limb: Limb) {
    const { surface, rings } = limb;
    const { count, sides } = rings;
    this.#limb = limb;
    this.#middles = Array.from({ length: count }, (_, i) => {
      let sum: Vec3 = [0, 0, 0];
      for (let s = 0; s < sides; s++) {
        sum = add(sum, vertexOf(surface.positions, i * sides + s));
      }
      return scale(sum, 1 / sides);
    });
  }

  /** The place on the bark at a height and a turn, the way it faces, and how thick the trunk is. */
  at(y: number, turn: number): Place & { readonly girth: number } {
    const { surface, rings } = this.#limb;
    const { count, sides } = rings;
    const middle = (i: number): Vec3 => this.#middles[i] as Vec3;
    let i = 1;
    while (i < count - 2 && middle(i + 1)[1] < y) i++;
    const [low, high] = [middle(i), middle(i + 1)];
    const up = Math.max(1e-3, high[1] - low[1]);
    const f = Math.min(1, Math.max(0, (y - low[1]) / up));
    const u = ((((turn / TAU) % 1) + 1) % 1) * sides;
    const s = Math.floor(u) % sides;
    const e = (s + 1) % sides;
    const k = u - Math.floor(u);
    const mixed = (of: ArrayLike<number>): Vec3 => {
      const ring = (row: number): Vec3 =>
        mix(vertexOf(of, row * sides + s), vertexOf(of, row * sides + e), k);
      return mix(ring(i), ring(i + 1), f);
    };
    const p = mixed(surface.positions);
    return {
      p,
      n: normalized(mixed(surface.normals)),
      girth: Math.max(0.02, Math.hypot(p[0] - low[0], p[2] - low[2])),
    };
  }

  /** The turn of the bark that looks away from the sun, where ivy likes to be. */
  shady(y: number): number {
    let least = 9;
    let shady = 0;
    for (let i = 0; i < 24; i++) {
      const turn = (i / 24) * TAU;
      const to = dot(this.at(y, turn).n, SUN);
      if (to >= least) continue;
      least = to;
      shady = turn;
    }
    return shady;
  }
}

/** A shoot that sets out up the bark. */
interface Shoot {
  readonly turn: number;
  readonly from: number;
  readonly tall: number;
  /** How far it leans to one side as it climbs. */
  readonly way: number;
  readonly thick: number;
  /** How many times it has parted already. */
  readonly depth: number;
}

/** A strand that has let go of the bark, anchored cleanly at u = 0 with gentle outward swing. */
function letGo(draw: Draw, { p, n }: Place): Vine {
  const long = 0.25 + 0.55 * draw();
  const out = normalized(atHeight(n, 0));
  const swing = lerp(0.025, 0.055, draw());
  const steps = Math.ceil(long / STEP);
  const places = Array.from({ length: steps + 1 }, (_, j) => {
    const u = j / steps;
    const off = swing * Math.sin(Math.PI * 0.65 * u);
    return { p: add(along(p, out, off), [0, -long * u, 0]), n: out };
  });
  return { places, wide: 0.05, isFree: true };
}

/** Lets one shoot climb, and those that part from it. They come before it in the list. */
function climb(
  draw: Draw,
  skin: Skin,
  { wide, high }: { readonly wide: number; readonly high: number },
  shoot: Shoot,
  into: Vine[],
): void {
  const { from, tall, way, thick, depth } = shoot;
  const places: Place[] = [];
  const k = draw() * 90;
  let a = shoot.turn;
  let y = from;
  while (y < from + tall && places.length < 260) {
    const place = skin.at(y, a);
    const bend =
      way + 0.9 * (fbm(y * 0.9 + k, k, 2) - 0.5) + 0.28 * Math.sin(y * 2.3 + k);
    places.push(place);
    a += (STEP * bend) / place.girth;
    y += STEP / Math.sqrt(1 + bend * bend);
    if (depth < 2 && places.length > 5 && draw() < 0.052) {
      const next = {
        turn: a,
        from: y,
        tall: (from + tall - y) * (0.35 + 0.5 * draw()),
        way: (draw() < 0.5 ? -1 : 1) * (0.7 + 0.8 * draw()),
        thick: thick * 0.7,
        depth: depth + 1,
      };
      climb(draw, skin, { wide, high }, next, into);
    }
    if (y > 0.9 && draw() < 0.03 + 0.05 * (y / high)) {
      into.push(letGo(draw, place));
    }
  }
  if (places.length > 2) {
    into.push({ places, wide: wide * thick, isFree: false });
  }
}

interface Ivied {
  /** About how many marks to spend. */
  readonly n: number;
  readonly seed: number;
  /** How high it climbs. */
  readonly high: number;
  /** Above 1 it is an old growth, broad and thick. */
  readonly lush?: number;
}

/** All the vines on a trunk. */
function vinesOn(
  draw: Draw,
  skin: Skin,
  {
    high,
    lush,
    wide,
    girth,
  }: Record<"high" | "lush" | "wide" | "girth", number>,
): readonly Vine[] {
  const vines: Vine[] = [];
  const size = { wide, high };
  const roots = 2 + Math.round(4.5 * Math.sqrt(girth) * lush);
  const shady = skin.shady(Math.min(1, high * 0.4));
  const middle = shady + (draw() - 0.5) * 0.8;
  for (let i = 0; i < roots; i++) {
    const f = (i + 0.5) / roots;
    const off = (i % 2 === 0 ? -1 : 1) * f * (1.5 + 0.9 * draw());
    const low = (lush > 1 ? 0.45 : 0.75) * f;
    const shoot = {
      turn: middle + off,
      from: 0,
      tall: high * (1.05 - low) * (0.75 + 0.4 * draw()),
      way: -0.25 * Math.sign(off) * draw(),
      thick: 1 - 0.3 * f,
      depth: 0,
    };
    climb(draw, skin, size, shoot, vines);
  }
  // A skirt of short shoots at the foot joins them.
  for (let i = 0; i < roots * 2; i++) {
    const shoot = {
      turn: middle + (draw() + draw() - 1) * 2.6,
      from: 0,
      tall: 0.35 + 0.9 * draw() * Math.min(1, high / 3),
      way: (draw() - 0.5) * 1.2,
      thick: 0.9,
      depth: 2,
    };
    climb(draw, skin, size, shoot, vines);
  }
  return vines;
}

/** The rod of a vine, under its leaves (including thin woody stems for hanging shoots). */
function rod(of: Growth, { places, wide, isFree }: Vine): void {
  const step = isFree ? 2 : 3;
  const lift = isFree ? 0 : 0.008;
  const line = places
    .filter((_, j) => j % step === 0 || j === places.length - 1)
    .map(({ p, n }) => along(p, n, lift));
  if (line.length < 2) return;
  const thick = isFree
    ? (t: number): number => 0.005 * (1 - 0.72 * t)
    : (t: number): number => (0.006 + 0.05 * wide) * (1 - 0.8 * t);
  timber(of, limbOf(line, thick, { sides: 4 }), R.bark, -0.2);
}

/** A place on a vine where its leaves lie. */
interface Spot extends Place {
  /** How far along the vine it is, 0 to 1. */
  readonly t: number;
  /** The way round the trunk there. */
  readonly round: Vec3;
  /** How wide the vine is there, and its value. */
  readonly wide: number;
  readonly tone: number;
}

/** Place `j` on vine `i`. */
function spotOn(vine: Vine, i: number, j: number, sway: number): Spot {
  const { places } = vine;
  const { p, n } = places[j] as Place;
  const t = j / places.length;
  const swell = Math.sin(Math.PI * Math.min(1, 0.3 + 0.68 * t));
  const uneven = noise(p[1] * 2.4 + i * 7 + sway, i);
  const clump = fbm(p[1] * 1.7 + sway, i * 3.7 + (p[0] + p[2]) * 1.4, 2) - 0.5;
  const lit = smooth(-0.35, 0.8, dot(n, SUN));
  return {
    p,
    n,
    t,
    round: normalized([-n[2], 0, n[0]]),
    wide: vine.wide * (0.35 + 0.65 * swell) * (0.65 + 0.7 * uneven),
    tone: lerp(-0.075, 0.05, lit) + 0.26 * clump,
  };
}

/** The soft shade that leaves throw on the bark under them. */
const stain = (
  { planter }: Growth,
  draw: Draw,
  { p, n, round, wide: w, tone }: Spot,
): void =>
  planter.paint.bags.stains.add({
    p: along(p, round, (draw() - 0.5) * w),
    n,
    dir: [draw() - 0.5, 1, draw() - 0.5],
    w: w * (1.3 + 0.5 * draw()),
    h: w * (1 + 0.4 * draw()),
    mark: MARK.puff,
    row: R.ivy,
    tone: tone - 0.2,
    face: 0,
    lift: 0.012,
    seed: draw(),
  });

/** A patch of leaves somewhere across a vine. */
function leafed(
  of: Growth,
  draw: Draw,
  { p, n, t, round, wide, tone }: Spot,
  girth: number,
  isFree: boolean,
): void {
  const patch = ivyWide(girth);
  const spread = isFree ? 0.03 : Math.max(0, wide * 1.35 - 0.36 * patch);
  const about = Math.max(0.1, girth);
  const o = (draw() + draw() - 1) * spread;
  const q = Math.abs(o) / (wide * 1.35);
  // The bark curves away under a patch at the side of a vine.
  const sunk = isFree ? 0 : -(o * o) / (2 * about);
  ivyPatch(of, draw, {
    p: along(along(p, round, o), n, sunk),
    out: normalized([
      n[0] + (round[0] * o) / about,
      n[1],
      n[2] + (round[2] * o) / about,
    ]),
    wide: isFree ? 0.1 : patch,
    leaf: (1 - 0.25 * t) * (girth < 0.12 ? 0.75 : 1),
    tone: tone + 0.03 * (0.5 - q),
    isHanging: isFree,
  });
}

export function ivy(
  of: Growth,
  trunk: Limb,
  { n: many, seed, high, lush = 1 }: Ivied,
): void {
  const draw = drawsFrom(seed);
  const skin = new Skin(trunk);
  const { girth } = skin.at(Math.min(1.2, high * 0.5), 0);
  const wide = Math.min(0.36, 0.06 + 0.27 * girth) * lush;
  const sway = draw() * 9;
  const vines = vinesOn(draw, skin, { high, lush, wide, girth });
  // How thickly leaves stand on a vine.
  const dense = (vine: Vine): number =>
    vine.isFree ? 0.45 : 0.4 + vine.wide / wide;
  const meters = vines.reduce(
    (sum, vine) => sum + vine.places.length * STEP * dense(vine),
    0,
  );
  const per = Math.min(620, (many * 0.93) / meters);
  // Leaves lie in small patches. One is laid whenever enough of the vine has gone by to fill it.
  let due = draw();
  for (const [i, vine] of vines.entries()) {
    rod(of, vine);
    const each = (per * STEP * dense(vine)) / IVY;
    for (const j of vine.places.keys()) {
      const spot = spotOn(vine, i, j, sway);
      if (!vine.isFree && j % 2 === 0) stain(of, draw, spot);
      for (due += each; due > 0; due -= 1) {
        leafed(of, draw, spot, girth, vine.isFree);
      }
    }
  }
}
