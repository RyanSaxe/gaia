// The corners of a coarser shape. Each takes the paint of all triangles that ended
// at its point, on the side it faces.

import type { Vec3 } from "@gaia/numbers";
import type { Corners, Triangles } from "../corners.ts";
import { listIn } from "../../lists.ts";
import { crossOf } from "../triangle.ts";
import type { Body } from "./body.ts";
import type { Back } from "./sheets.ts";
import { type Over, tintedTone } from "./tint.ts";

/** Looks are counted below this, so that a point and a look make one number. */
const LOOKS = 65_536 * 16;
/** How far the two sides of a sheet without thickness are set apart, in meters. */
const APART = 0.004;

/** Corners that were painted, and how much surface each stands for. */
type Painted = (readonly [corner: number, area: number])[];

/** A corner to be made: where it lies, whose paint it takes, and the way it faces. */
interface Wanted {
  readonly point: number;
  readonly triangle: number;
  readonly corner: number;
  readonly go: Vec3;
  /** Where its paint is filed. */
  readonly from: number;
}

export class Paints {
  readonly #body: Body;
  readonly #painted = new Map<number, Painted>();
  readonly #over = new Map<number, Over[]>();
  /** The corners made for each point and look, by the way they face. */
  readonly #made = new Map<number, { id: number; n: Vec3 }[]>();
  /** The corner made in front of each point. */
  readonly #front = new Map<number, number>();

  constructor(
    body: Body,
    home: (point: number) => number,
    tints: readonly (readonly [corner: number, over: Over])[],
  ) {
    this.#body = body;
    const { corners, pointOf } = body;
    const lookOf = new Map<number, number>();
    const n = [0, 0, 0];
    for (let t = 0; t < body.count; t++) {
      const look = body.look(t);
      const three = [0, 1, 2].map((k) => body.corner(t, k)) as [
        number,
        number,
        number,
      ];
      for (const c of three) if (!lookOf.has(c)) lookOf.set(c, look);
      if (body.isLost(t)) continue;
      const area = crossOf(corners.places, ...three, n) / 6 + 1e-9;
      for (const c of three) {
        const key = home(pointOf[c] as number) * LOOKS + look;
        listIn(this.#painted, key).push([c, area]);
      }
    }
    for (const [c, over] of tints) {
      const key = home(pointOf[c] as number) * LOOKS + (lookOf.get(c) ?? 0);
      listIn(this.#over, key).push(over);
    }
  }

  /** Makes the corners of all that stays and of the backs of its sheets. */
  made(
    isSheet: ReadonlySet<number>,
    backs: readonly Back[],
  ): {
    readonly triangles: Triangles;
    readonly to: ReadonlyMap<number, readonly number[]>;
  } {
    const body = this.#body;
    const { corners, groups } = body;
    corners.hold(corners.count + 3 * (body.count + backs.length));
    const triangles: Triangles = new Map();
    const to = new Map<number, number[]>();
    const n = [0, 0, 0];
    const add = (
      t: number,
      wantedFor: (n: Vec3) => Wanted[],
      side: 1 | -1,
    ): void => {
      const long = body.cross(t, n);
      if (long < 1e-9) return;
      const facing = n.map((v) => v / (side * long)) as unknown as Vec3;
      const group = groups[t] as number;
      const list = listIn(triangles, group);
      listIn(to, group).push(body.piece(t));
      for (const wanted of wantedFor(facing)) {
        list.push(this.#cornerFor(wanted, facing, side === 1));
      }
    };
    for (let t = 0; t < body.count; t++) {
      if (!body.stays(t)) continue;
      const by = isSheet.has(t) ? APART : 0;
      add(t, ([x, y, z]) => this.#front3(t, [by * x, by * y, by * z]), 1);
    }
    for (const back of backs) {
      if (body.stays(back.triangle)) {
        add(back.triangle, () => this.#back3(back), -1);
      }
    }
    return { triangles, to };
  }

  #front3(t: number, go: Vec3): Wanted[] {
    const body = this.#body;
    return [0, 1, 2].map((corner) => {
      const point = body.point(t, corner);
      const from = point * LOOKS + body.look(t);
      return { point, triangle: t, corner, go, from };
    });
  }

  #back3({ triangle, corners }: Back): Wanted[] {
    const body = this.#body;
    return [0, 2, 1].map((k) => {
      const own = corners[k] as Back["corners"][number];
      const from =
        body.point(own.triangle, own.corner) * LOOKS + body.look(own.triangle);
      return { ...own, point: body.point(triangle, k), from };
    });
  }

  /** The corner of a point that looks like this and faces about this way. */
  #cornerFor(wanted: Wanted, n: Vec3, isFront: boolean): number {
    const { point, triangle } = wanted;
    const key = point * LOOKS + this.#body.look(triangle);
    const near = listIn(this.#made, key);
    const had = near.find(
      ({ n: m }) => m[0] * n[0] + m[1] * n[1] + m[2] * n[2] > 0.8,
    );
    if (had !== undefined) return had.id;
    const { corners } = this.#body;
    const id = corners.count++;
    near.push({ id, n });
    const front = this.#front.get(point);
    if (isFront) this.#front.set(point, id);
    else if (front !== undefined) corners.sewn.set(id, front);
    this.#write(id, wanted, n);
    return id;
  }

  #write(
    id: number,
    { point, triangle, corner, go, from }: Wanted,
    n: Vec3,
  ): void {
    const body = this.#body;
    const { corners, places, how } = body;
    const own = body.corner(triangle, corner);
    const painted = this.#painted.get(from) ?? [[own, 1] as const];
    const mean = meanOf(corners, painted, n);
    const at = places.subarray(point * 3, point * 3 + 3);
    corners.places[id * 3] = (at[0] as number) + go[0];
    corners.places[id * 3 + 1] = (at[1] as number) / how.flat + go[1];
    corners.places[id * 3 + 2] = (at[2] as number) + go[2];
    corners.normals.set(mean.n, id * 3);
    const row = body.rowOf(triangle);
    corners.rows[id] = row;
    const over = this.#over.get(from);
    const area = painted.reduce((sum, [, size]) => sum + size, 0);
    corners.tone[id] =
      over === undefined || how.ramps === undefined
        ? mean.tone
        : tintedTone(how.ramps, row, mean.tone, area, over);
    corners.open[id] = Math.round(mean.open);
    corners.mix[id] = Math.round(mean.mix);
    if (corners.flex !== undefined) corners.flex[id] = Math.round(mean.flex);
    corners.share?.set(mean.share.map(Math.round), id * 4);
    const first = (painted[0] as Painted[number])[0] * 3;
    const palettes = corners.palettes?.subarray(first, first + 2);
    if (palettes === undefined) return;
    corners.palettes?.set([...palettes, mean.between], id * 3);
  }
}

/** The mean of the paint at some corners. What faces the way `n` counts most, and what faces away next to nothing. */
function meanOf(
  { normals, tone, open, mix, share, palettes, flex }: Corners,
  painted: Painted,
  n: Vec3,
): {
  readonly n: Vec3;
  readonly tone: number;
  readonly open: number;
  readonly mix: number;
  readonly share: readonly number[];
  readonly between: number;
  readonly flex: number;
} {
  // Tone, openness, share of the second ramp, normal, shares of four ramps, share of the second palette, cloth flex.
  const sums = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  let whole = 0;
  for (const [c, area] of painted) {
    const [x, y, z] = normals.subarray(c * 3, c * 3 + 3) as unknown as Vec3;
    const faces = x * n[0] + y * n[1] + z * n[2];
    const w = area * (faces > 0 ? faces * faces : 0) + area * 1e-4;
    whole += w;
    const add = (k: number, v: number | undefined): void => {
      sums[k] = (sums[k] as number) + w * (v ?? 0);
    };
    add(0, tone[c]);
    add(1, open[c]);
    add(2, mix[c]);
    add(3, x);
    add(4, y);
    add(5, z);
    for (let k = 0; k < 4; k++) add(6 + k, share?.[c * 4 + k]);
    add(10, palettes?.[c * 3 + 2]);
    add(11, flex?.[c]);
  }
  const mean = (k: number): number => (sums[k] as number) / whole;
  const [sx, sy, sz] = sums.slice(3, 6) as [number, number, number];
  const long = Math.hypot(sx, sy, sz);
  return {
    n: long < 1e-6 * whole ? n : [sx / long, sy / long, sz / long],
    tone: mean(0),
    open: mean(1),
    mix: mean(2),
    share: [mean(6), mean(7), mean(8), mean(9)],
    between: mean(10),
    flex: mean(11),
  };
}
