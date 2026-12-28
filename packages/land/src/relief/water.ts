// Everything wet: lakes and ponds, brooks with their falls, and the sea. What stands
// in the water is in shore.ts.

import type { Paint } from "@gaia/forms";
import { TAU, clamp, drawsFrom, lerp, noise, smooth } from "@gaia/numbers";
import type { Reach } from "@gaia/plan";
import { type Brink, CASCADE_DROP, brinksOn, fallOn } from "./falls.ts";
import type { Land } from "./land.ts";
import { type Bank, type Water, levelNormals, openness } from "./sheets.ts";
import { CELL } from "./squares.ts";

/** How high things stand near a water, looked up by cells of five meters. */
function topsAbout(
  { plan: { placed } }: Land,
  x0: number,
  z0: number,
  far: number,
): (x: number, z: number) => number {
  const cell = 5;
  const tops = new Map<number, number>();
  const key = (x: number, z: number): number =>
    (Math.floor(x / cell) + 4096) * 8192 + Math.floor(z / cell) + 4096;
  const high = ({ stature, seat, reach }: (typeof placed)[number]): number => {
    if (stature === "crown") return 2 * reach + 1.2;
    return seat === "heart" ? 12 : 6;
  };
  for (const thing of placed) {
    const { stature, reach, x, z } = thing;
    if (stature !== "crown" && stature !== "walls") continue;
    if (Math.hypot(x - x0, z - z0) > far) continue;
    for (let a = -reach; a <= reach; a += cell) {
      for (let b = -reach; b <= reach; b += cell) {
        const k = key(x + a, z + b);
        tops.set(k, Math.max(tops.get(k) ?? 0, high(thing)));
      }
    }
  }
  return (x, z) => tops.get(key(x, z)) ?? 0;
}

/** Meters from the water at which the skyline is read. */
const LOOKS = [2, 4, 7, 11, 16, 24, 36, 54, 80, 115] as const;

function skylineAt(
  { rough }: Land,
  tops: (x: number, z: number) => number,
  x: number,
  z: number,
  level: number,
): Bank {
  let [all, east, south] = [0, 0, 0];
  for (let k = 0; k < 16; k++) {
    const sx = Math.sin((k / 16) * TAU);
    const sz = Math.cos((k / 16) * TAU);
    let up = 0;
    for (const r of LOOKS) {
      const [px, pz] = [x + sx * r, z + sz * r];
      up = Math.max(up, (rough(px, pz) - level + tops(px, pz)) / r);
    }
    // Crowns let the sky through and ripples break them, so a painter gives the bank less of the water than a mirror would.
    up = Math.min(up * 0.78, 1.2);
    all += up / 16;
    east += (up * sx) / 8;
    south += (up * sz) / 8;
  }
  return [all, east, south];
}

/** Meters between places where the skyline over a lake is read. It changes slowly, and is spread between. */
const SKY = 6;

/** Meters that the rim of still water dips, by how far it is from the shore and whether it lies under dry bank. Up a brook that runs in, two sheets at one height would show now one and now the other, so there the brook lies over the rim. Everywhere else the rim is under the bank. */
const dipOf = (shore: number, deep: number): number =>
  deep < 0 ? 0.045 : 0.03 * smooth(1.2, 2.2, shore);

/** A lake or a pond. Its sheet uses the same points as the finest earth under it, so the waterline is exactly where the two meet. */
export function stillWater(
  land: Land,
  { at: [cx, cz], radius, level }: Land["stills"][number],
): Water {
  const span = radius + 3;
  const i0 = Math.floor((cx - span) / CELL);
  const j0 = Math.floor((cz - span) / CELL);
  const n = Math.ceil((2 * span) / CELL) + 1;
  const wide = n + 1;
  const tops = topsAbout(land, cx, cz, radius + 90);
  const m = Math.ceil((n * CELL) / SKY) + 2;
  const sky = new Map<number, Bank>();
  const skyAt = (a: number, b: number): Bank => {
    let had = sky.get(b * m + a);
    if (had === undefined) {
      const x = i0 * CELL + a * SKY;
      const z = j0 * CELL + b * SKY;
      sky.set(b * m + a, (had = skylineAt(land, tops, x, z, level)));
    }
    return had;
  };
  const deep = Float32Array.from({ length: wide * wide }, (_, k) => {
    const x = (i0 + (k % wide)) * CELL;
    const z = (j0 + Math.floor(k / wide)) * CELL;
    const s = land.shore(x, z);
    // Stop the pond grid cleanly at a brook mouth so grid-cell quads never stair-step up the stream channel.
    const limit = land.brook(x, z) < 2.2 ? 0.35 : 2.6;
    return s < limit ? level - land.height(x, z) : -1;
  });
  const ids = new Int32Array(wide * wide).fill(-1);
  const positions: number[] = [];
  const depth: number[] = [];
  const ao: number[] = [];
  const bank: number[] = [];
  const index: number[] = [];
  const point = (a: number, b: number): number => {
    const k = b * wide + a;
    if ((ids[k] as number) >= 0) return ids[k] as number;
    const u = (a * CELL) / SKY;
    const v = (b * CELL) / SKY;
    const p = Math.floor(u);
    const q = Math.floor(v);
    const [x, z] = [(i0 + a) * CELL, (j0 + b) * CELL];
    const d = deep[k] as number;
    const s = land.shore(x, z);
    // Tuck the pond rim cleanly under a brook mouth strictly outside the shoreline (s > 0).
    const mouthDip = land.brook(x, z) < 2.2 ? 0.08 * smooth(0, 0.75, s) : 0;
    positions.push(x, level - dipOf(s, d) - mouthDip, z);
    depth.push(Math.max(-0.3, d));
    const held = ([0, 1, 2] as const).map((c) =>
      lerp(
        lerp(skyAt(p, q)[c], skyAt(p + 1, q)[c], u - p),
        lerp(skyAt(p, q + 1)[c], skyAt(p + 1, q + 1)[c], u - p),
        v - q,
      ),
    );
    bank.push(...held);
    ao.push(openness(held[0] as number));
    ids[k] = depth.length - 1;
    return depth.length - 1;
  };
  for (let b = 0; b < n; b++) {
    for (let a = 0; a < n; a++) {
      const k = b * wide + a;
      const isWet = [k, k + 1, k + wide, k + wide + 1].some(
        (c) => (deep[c] as number) > 0,
      );
      if (!isWet) continue;
      const p = point(a, b);
      const q = point(a + 1, b);
      const r = point(a, b + 1);
      const s = point(a + 1, b + 1);
      index.push(p, r, q, q, r, s);
    }
  }
  return {
    mesh: { positions, normals: levelNormals(depth.length), index },
    depth,
    ao,
    bank,
    mix: new Float32Array(depth.length),
    flow: new Float32Array(depth.length * 2),
  };
}

/** Where the points of a row lie across a brook, against half its width. Past its banks the sheet runs on under the turf. */
const ACROSS = [-1.45, -1, -0.62, -0.25, 0.25, 0.62, 1, 1.45] as const;

/** One row of the sheet across a brook. */
interface Row {
  readonly at: Pick<Reach, "x" | "z" | "half" | "rush">;
  readonly y: number;
  /** The way the water runs. */
  readonly way: readonly [dx: number, dz: number];
  /** Whether it hangs together with the row before. */
  readonly isJoined: boolean;
  /** Whether it ends at its own banks, as beside a brink. */
  readonly isTrimmed: boolean;
  /** The most depth it shows, where it goes over a brink. */
  readonly most?: number;
  /** How far it has slowed down to still water, 0 to 1. */
  readonly still?: number;
}

/** The sheet of one brook, laid row by row. */
class Ribbon implements Water {
  readonly #land: Land;
  readonly mesh: {
    readonly positions: number[];
    readonly normals: number[];
    readonly index: number[];
  } = { positions: [], normals: [], index: [] };
  readonly depth: number[] = [];
  readonly ao: number[] = [];
  readonly bank: number[] = [];
  readonly mix: number[] = [];
  readonly flow: number[] = [];
  sky: Bank = [0, 0, 0];

  constructor(land: Land) {
    this.#land = land;
  }

  /** Meters that the sheet runs on past its bank there, so that no bay is cut off by its rim. */
  #rim({ at: p, y, way: [dx, dz], isTrimmed }: Row, u: number): number {
    if (isTrimmed || Math.abs(u) < 1.2) return 0;
    const side = Math.sign(u);
    const isOver = (by: number): boolean => {
      const far = p.half * 1.45 + by;
      return (
        this.#land.height(p.x - dz * side * far, p.z + dx * side * far) > y
      );
    };
    return [0.9, 0.6, 0.3].find(isOver) ?? 0;
  }

  lay(row: Row): void {
    // Water about to go over a brink leans gently toward the sky without creating an abrupt bright band.
    const held =
      row.most === undefined
        ? this.sky
        : (this.sky.map((v) => v * 0.62) as unknown as Bank);
    const first = this.depth.length;
    for (const u of ACROSS) this.#point(row, u, held);
    if (!row.isJoined) return;
    const m = ACROSS.length;
    for (let k = 0; k < m - 1; k++) {
      const q = first - m + k;
      this.mesh.index.push(q, q + 1, q + m, q + 1, q + m + 1, q + m);
    }
  }

  #point(row: Row, u: number, held: Bank): void {
    const { at: p, y, isTrimmed, most = Infinity, still = 0 } = row;
    const [dx, dz] = row.way;
    const e = isTrimmed ? clamp(u, -1.12, 1.12) : u;
    const far = e * p.half + Math.sign(u) * this.#rim(row, u);
    const x = p.x - dz * far;
    const z = p.z + dx * far;
    const ground = this.#land.height(x, z);
    // Where the ground falls away beside a brink, the rim of the sheet turns down into the earth, so it never stands in the air.
    const isHanging = isTrimmed && Math.abs(u) > 1 && ground < y;
    this.mesh.positions.push(x, isHanging ? y - 0.3 : y, z);
    this.mesh.normals.push(0, 1, 0);
    const least = Math.abs(u) > 0.9 && !isTrimmed ? -0.3 : 0.02;
    this.depth.push(Math.max(least, Math.min(y - ground, most)));
    this.ao.push(openness(held[0]));
    this.bank.push(...held);
    // Quick water is broken and bright, and from afar that is the thread one sees.
    const quick = isTrimmed
      ? 0
      : 0.42 * smooth(0.02, 0.4, p.rush) * (1 - still);
    this.mix.push(
      quick * (1 - u * u * 0.4) * (0.6 + 0.8 * noise(x / 0.7, z / 0.7)),
    );
    const speed = lerp(0.25, 0.6, p.rush) * (1 - still);
    this.flow.push(dx * speed, dz * speed);
  }
}

/** The last point of a brook that shows: it flares smoothly inside the still water it runs into. */
function lastOf(land: Land, brook: readonly Reach[]): number {
  const i = brook.findIndex(({ x, z }, k) => k >= 4 && land.shore(x, z) < -2);
  return i < 0 ? brook.length - 1 : i;
}

/** One brook: its water from spring to mouth, and white water at its falls. */
export function brookWater(land: Land, id: number, paint: Paint): Water[] {
  const brook = land.brooks[id] as readonly Reach[];
  const at = (i: number): Reach =>
    brook[clamp(i, 0, brook.length - 1)] as Reach;
  const middle = at(brook.length >> 1);
  const tops = topsAbout(land, middle.x, middle.z, 400);
  const brinks = new Map(brinksOn(brook).map((f) => [f.i, f]));
  const cascades = new Map(
    [...brinks.entries()].filter(([, f]) => f.drop >= CASCADE_DROP),
  );
  const last = lastOf(land, brook);
  const ribbon = new Ribbon(land);
  /** The water before and behind a steep waterfall brink. */
  const goOver = (f: Brink, i: number, y: number): void => {
    const way = [Math.sin(f.turn), Math.cos(f.turn)] as const;
    ribbon.lay({
      at: { x: f.x, z: f.z, half: at(i - 1).half, rush: 0.5 },
      y: f.top,
      way,
      isJoined: i > 0,
      isTrimmed: true,
      most: 0.35,
    });
    ribbon.lay({
      at: {
        x: f.x + way[0] * 0.05,
        z: f.z + way[1] * 0.05,
        half: at(i).half,
        rush: 1,
      },
      y,
      way,
      isJoined: false,
      isTrimmed: true,
      most: 0.5,
    });
  };
  for (let i = 0; i <= last; i++) {
    const p = at(i);
    const a = at(i - 2);
    const b = at(i + 2);
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const s = land.shore(p.x, p.z);
    // Flare the brook mouth organically into the pond and dip smoothly beneath its still sheet.
    const flared = {
      ...p,
      half: p.half * (1 + 0.36 * smooth(4.5, -0.8, s)),
      rush: brinks.has(i) && !cascades.has(i) ? Math.max(p.rush, 0.55) : p.rush,
    };
    const y = p.level - 0.022 * smooth(0.45, -0.65, s);
    // Toward its mouth it comes to be as still water is, or one would see a line where it goes under.
    const still = smooth(8.5, 0.4, s);
    // A brook lies open to the sky between its banks. Were they mirrored whole, it would be as dark as they are and read as a track.
    if (i % 6 === 0 || still > 0) {
      ribbon.sky = skylineAt(land, tops, p.x, p.z, p.level).map(
        (v) => v * lerp(0.5, 1, still),
      ) as unknown as Bank;
    }
    const f = cascades.get(i);
    if (f !== undefined) goOver(f, i, y);
    const isBeside = f !== undefined || cascades.has(i + 1);
    ribbon.lay({
      at: flared,
      y,
      way: [(b.x - a.x) / l, (b.z - a.z) / l],
      isJoined: i > 0,
      isTrimmed: isBeside,
      still,
      ...(isBeside && { most: 0.45 }),
    });
  }
  const draw = drawsFrom(land.plan.seed + id * 977);
  const falls = [...brinks.values()]
    .filter((f) => f.i <= last)
    .flatMap((f) => fallOn(paint, draw, f, ribbon.sky));
  return [ribbon, ...falls];
}

/** The sea out to the horizon, if there is one. */
export function seaWater({ wild, plan }: Land): Water | undefined {
  if (wild.seaward === undefined) return undefined;
  const around = 300;
  const rings = 190;
  const near = plan.size * 0.44;
  const positions: number[] = [];
  const depth: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const d =
      r < 110
        ? near + r * 5.2
        : (near + 572) * (19000 / (near + 572)) ** ((r - 110) / (rings - 110));
    for (let a = 0; a <= around; a++) {
      const t = wild.seaward + (a / around - 0.5) * 3.2;
      const x = Math.sin(t) * d;
      const z = Math.cos(t) * d;
      const out = -wild.toSea(x, z);
      positions.push(x, 0, z);
      depth.push(
        out < 0
          ? Math.max(-0.3, out * 0.055)
          : 0.055 * Math.min(40, out) + 14 * smooth(14, 130, out),
      );
      if (r === rings || a === around || out <= -14) continue;
      const k = r * (around + 1) + a;
      index.push(k, k + around + 1, k + 1);
      index.push(k + 1, k + around + 1, k + around + 2);
    }
  }
  const count = depth.length;
  return {
    mesh: { positions, normals: levelNormals(count), index },
    depth,
    ao: Array.from({ length: count }, () => 0),
    bank: new Float32Array(count * 3),
    mix: new Float32Array(count),
    flow: new Float32Array(count * 2),
  };
}
