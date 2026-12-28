// Wood and other solid things gathered into one piece: posts, planks, trunks and
// limbs, each with a ramp and a value of its own.

import { type Vec3, add, drawsFrom, noise, scale, sub } from "@gaia/numbers";
import { boxOf } from "../bodies.ts";
import type { Surface } from "../surface.ts";
import { Matrix4, Quaternion, Vector3 } from "../three.ts";
import { R } from "./light.ts";
import { MARK, type Marks } from "./marks.ts";

/** How the rings of a limb lie, so that it can be kept as a curve with thickness and not as triangles. Its surface has `sides` places a ring. */
export interface Rings {
  readonly count: number;
  readonly sides: number;
  /** Whether the grass throws light back on it. */
  readonly bounce: boolean;
  /** Whether it stands free of everything else. */
  readonly free: boolean;
  /** The middle of each ring. */
  readonly line: readonly Vec3[];
  /** Where it grows out of another limb: a place on that one's line, the way it runs there and how thick it is. */
  readonly joins?: {
    readonly to: Vec3;
    readonly way: Vec3;
    readonly radius: number;
  };
}

/** A limb as it lies in a solid. */
export interface Sweep extends Rings {
  readonly row: number;
  readonly positions: ArrayLike<number>;
  readonly normals: ArrayLike<number>;
  readonly tone: readonly number[];
}

/** The place of a piece in its solid. */
export type Pose = Matrix4;

const HERE: Pose = new Matrix4();

const onward = (p: Vec3, pose: Pose): Vec3 =>
  new Vector3(...p).applyMatrix4(pose).toArray();
const wayward = (p: Vec3, pose: Pose): Vec3 =>
  new Vector3(...p).transformDirection(pose).toArray();

/** The turn that brings the upright to a way. */
const uprightTo = (way: Vec3): Quaternion =>
  new Quaternion().setFromUnitVectors(
    new Vector3(0, 1, 0),
    new Vector3(...way).normalize(),
  );

/** The side of a plank or beam that shows its grain, in the plank's own frame. */
export interface Plank {
  readonly p: Vec3;
  /** The way the wood runs. */
  readonly way: Vec3;
  readonly long: number;
  readonly wide: number;
  readonly row: number;
  readonly tone: number;
  readonly pose: Pose;
}

/** Paints the grain of a plank. It is asked for every plank, also one that is too small to show any. */
export type Grain = (plank: Plank) => void;

/** Whether a plank is of planed wood, and large enough to show its grain. */
export const showsGrain = (row: number, wide: number, long: number): boolean =>
  (row === R.timber || row === R.white) && wide >= 0.075 && long >= 0.5;

/** Streaks along timber, laid as marks. */
export const streaks =
  (marks: Marks, draw: () => number): Grain =>
  ({ p, way, long, wide, row, tone, pose }): void => {
    if (!showsGrain(row, wide, long)) return;
    const n = new Vector3(0, 0, 1).transformDirection(pose);
    const t = new Vector3(...way).transformDirection(pose);
    const s = new Vector3().crossVectors(n, t);
    for (let i = 0; i < long * wide * 330; i++) {
      const a = draw() - 0.5;
      const b = draw() - 0.5;
      const l = Math.min(long * 0.3, 0.07 + 0.13 * draw());
      const h = 0.006 + wide * 0.07 * draw();
      const grain = noise(a * long * 2 + p[0] * 3, b * 3 + p[1]) - 0.5;
      const own = tone + (row === R.white ? -0.05 : 0) + grain * 0.22;
      marks.add({
        p: new Vector3(...p)
          .applyMatrix4(pose)
          .addScaledVector(t, a * (long - l * 2))
          .addScaledVector(s, b * wide * 0.8)
          .toArray(),
        n: n.toArray(),
        dir: t.toArray(),
        w: l,
        h,
        mark: MARK.streak,
        row,
        tone: own + (draw() - 0.5) * 0.08,
        face: 0,
        lift: 0.006,
        seed: draw(),
      });
    }
  };

export class Solids {
  /** Loose triangles, three corners each, and the ramp and value of every corner. */
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly rows: number[] = [];
  readonly tone: number[] = [];
  /** Per-corner cloth wind weight in [0, 1], allocated lazily only when a flexing surface is added. */
  flex: number[] | undefined;
  readonly sweeps: Sweep[] = [];
  /** The draws its grain is laid by. */
  readonly draw = drawsFrom(77);
  #grain: Grain | undefined;

  /** Has every plank from now on grained by `grain`. */
  grained(grain: Grain): void {
    this.#grain = grain;
  }

  /** Adds a surface as loose triangles. */
  add(surface: Surface, row: number, tone = 0, pose = HERE): void {
    const { positions, normals } = surface.under(pose);
    this.#pushFlex(surface.index, surface.flex);
    for (const v of surface.index) {
      for (let k = v * 3; k < v * 3 + 3; k++) {
        this.positions.push(positions[k] as number);
        this.normals.push(normals[k] as number);
      }
      this.rows.push(row);
      this.tone.push(tone + (surface.tone?.[v] ?? 0));
    }
  }

  #pushFlex(index: readonly number[], flex: Float32Array | undefined): void {
    if (flex !== undefined) {
      this.flex ??= Array.from({ length: this.rows.length }, () => 0);
      for (const v of index) this.flex.push(flex[v] ?? 0);
    } else if (this.flex !== undefined) {
      for (let i = 0; i < index.length; i++) this.flex.push(0);
    }
  }

  /** Adds a limb that keeps its rings. */
  sweep(
    surface: Surface,
    { joins, ...rings }: Rings,
    row: number,
    tone = 0,
    pose = HERE,
  ): void {
    const { positions, normals, count } = surface.under(pose);
    this.sweeps.push({
      ...rings,
      row,
      line: rings.line.map((p) => onward(p, pose)),
      positions,
      normals,
      tone: Array.from(
        { length: count },
        (_, i) => tone + (surface.tone?.[i] ?? 0),
      ),
      ...(joins === undefined
        ? {}
        : {
            joins: {
              to: onward(joins.to, pose),
              way: wayward(joins.way, pose),
              radius: joins.radius * pose.getMaxScaleOnAxis(),
            },
          }),
    });
  }

  /** A plank about its middle, turned by `roll` about the way it faces. */
  box(
    at: Vec3,
    [w, h, d]: Vec3,
    row: number,
    tone = 0,
    {
      roll = 0,
      pose = HERE,
    }: { readonly roll?: number; readonly pose?: Pose } = {},
  ): void {
    this.#grain?.({
      p: [at[0], at[1], at[2] + d / 2],
      way: w > h ? [1, 0, 0] : [0, 1, 0],
      long: Math.max(w, h),
      wide: Math.min(w, h),
      row,
      tone,
      pose,
    });
    this.add(
      boxOf(w, h, d)
        .turnedZ(roll)
        .shifted(...at),
      row,
      tone,
      pose,
    );
  }

  /** A beam from one place to another. */
  bar(
    a: Vec3,
    b: Vec3,
    [wide, deep]: readonly [wide: number, deep: number],
    row: number,
    tone = 0,
    pose = HERE,
  ): void {
    const way = sub(b, a);
    const long = new Vector3(...a).distanceTo(new Vector3(...b));
    const middle = new Vector3(...a).lerp(new Vector3(...b), 0.5);
    this.#grain?.({
      p: add(middle.toArray(), [0, 0, deep / 2]),
      way: new Vector3(...way).normalize().toArray(),
      long,
      wide,
      row,
      tone,
      pose,
    });
    const turn = new Matrix4().makeRotationFromQuaternion(uprightTo(way));
    this.add(
      boxOf(wide, long, deep)
        .under(turn)
        .shifted(...scale(add(a, b), 1 / 2)),
      row,
      tone,
      pose,
    );
  }
}
