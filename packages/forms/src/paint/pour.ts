// Pouring one paint into another, as when a bench that was painted round the
// origin is set down in a garden.

import { type Vec3, turnY } from "@gaia/numbers";
import { type Mesh, vertexOf } from "../mesh.ts";
import { Surface } from "../surface.ts";
import { Matrix4, Quaternion, Vector3 } from "../three.ts";
import { PER_MARK } from "./marks.ts";
import {
  BAGS,
  type Motion,
  type Paint,
  type Placed,
  type Wash,
} from "./paint.ts";
import type { Solids, Sweep } from "./solids.ts";

/** Transforms a `Motion`'s local-space pivot (full matrix) and rotation/hinge axis (upper 3x3, re-normalized) through `pose`. */
export function motionUnder(motion: Motion, pose: Matrix4): Motion {
  const pivot: Vec3 = new Vector3(...motion.pivot).applyMatrix4(pose).toArray();
  if (motion.kind === "bob") return { ...motion, pivot };
  const axis: Vec3 = new Vector3(...motion.axis)
    .transformDirection(pose)
    .toArray();
  return { ...motion, pivot, axis };
}

/** Where a paint is set down: its place, and the way it is turned about the upright axis. */
class Spot {
  readonly #at: Vec3;
  readonly #yaw: number;
  readonly #cos: number;
  readonly #sin: number;
  readonly #spin: Quaternion;
  readonly #pose: Matrix4;

  constructor(at: Vec3, yaw: number) {
    this.#at = at;
    this.#yaw = yaw;
    this.#cos = Math.cos(yaw);
    this.#sin = Math.sin(yaw);
    this.#spin = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
    this.#pose = new Matrix4().makeRotationY(yaw).setPosition(...at);
  }

  turned(way: Vec3): Vec3 {
    return turnY(way, this.#yaw);
  }

  moved([x, y, z]: Vec3): Vec3 {
    const [ox, oy, oz] = this.#at;
    return [
      ox + x * this.#cos + z * this.#sin,
      oy + y,
      oz - x * this.#sin + z * this.#cos,
    ];
  }

  mesh(from: Mesh): Surface {
    const { positions, normals, index, flex } = from;
    const tone =
      "tone" in from
        ? (from as { readonly tone?: ArrayLike<number> | undefined }).tone
        : undefined;
    return new Surface(
      Float32Array.from(positions),
      Float32Array.from(normals),
      index,
      tone && Float32Array.from(tone),
      flex && Float32Array.from(flex),
    ).under(this.#pose);
  }

  motion(from: Motion): Motion {
    return motionUnder(from, this.#pose);
  }

  placed({ p, turn, light, ...rest }: Placed): Placed {
    const spin = this.#spin;
    return {
      ...rest,
      p: new Vector3(...p)
        .applyQuaternion(spin)
        .add(new Vector3(...this.#at))
        .toArray(),
      turn:
        typeof turn === "number"
          ? turn + this.#yaw
          : spin
              .clone()
              .multiply(new Quaternion(...turn))
              .toArray(),
      ...(light === undefined
        ? {}
        : { light: new Vector3(...light).applyQuaternion(spin).toArray() }),
    };
  }
}

/** Changes numbers three at a time. */
function threes(
  of: ArrayLike<number>,
  change: (p: Vec3) => Vec3,
  into: number[] = [],
): number[] {
  for (let i = 0; i < of.length; i += 3) {
    into.push(...change(vertexOf(of, i / 3)));
  }
  return into;
}

function swept({ joins, ...sweep }: Sweep, spot: Spot): Sweep {
  return {
    ...sweep,
    line: sweep.line.map((p) => spot.moved(p)),
    positions: threes(sweep.positions, (p) => spot.moved(p)),
    normals: threes(sweep.normals, (n) => spot.turned(n)),
    ...(joins === undefined
      ? {}
      : {
          joins: {
            to: spot.moved(joins.to),
            way: spot.turned(joins.way),
            radius: joins.radius,
          },
        }),
  };
}

function pourSolids(to: Solids, from: Solids, spot: Spot): void {
  const before = to.rows.length;
  threes(from.positions, (p) => spot.moved(p), to.positions);
  threes(from.normals, (n) => spot.turned(n), to.normals);
  for (const row of from.rows) to.rows.push(row);
  for (const tone of from.tone) to.tone.push(tone);
  if (from.flex !== undefined) {
    to.flex ??= Array.from({ length: before }, () => 0);
    for (const f of from.flex) to.flex.push(f);
  } else if (to.flex !== undefined) {
    for (let i = 0; i < from.rows.length; i++) to.flex.push(0);
  }
  for (const sweep of from.sweeps) to.sweeps.push(swept(sweep, spot));
}

function pourWashes(to: Wash[], from: readonly Wash[], spot: Spot): void {
  for (const wash of from) {
    const mesh = spot.mesh(wash.mesh);
    const tone = wash.tone ?? mesh.tone;
    to.push({
      ...wash,
      mesh,
      ...(tone === undefined ? {} : { tone }),
    });
  }
}

/** Pours all of a paint into another, set down at a place and turned by `yaw`. The paint it came from stays as it was. */
export function pour(
  to: Paint,
  from: Paint,
  at: Vec3 = [0, 0, 0],
  yaw = 0,
): void {
  const spot = new Spot(at, yaw);
  for (const name of BAGS) {
    const { numbers } = from.bags[name];
    const into = to.bags[name].numbers;
    for (let i = 0; i < numbers.length; i += PER_MARK) {
      const [x, y, z, w, nx, ny, nz, h, dx, dy, dz, ...rest] = numbers.slice(
        i,
        i + PER_MARK,
      ) as [
        ...[x: number, y: number, z: number, w: number],
        ...[nx: number, ny: number, nz: number, h: number],
        ...[dx: number, dy: number, dz: number, ...rest: number[]],
      ];
      into.push(...spot.moved([x, y, z]), w);
      into.push(...spot.turned([nx, ny, nz]), h);
      into.push(...spot.turned([dx, dy, dz]), ...rest);
    }
  }
  pourSolids(to.wood, from.wood, spot);
  pourSolids(to.built, from.built, spot);
  pourWashes(to.washes, from.washes, spot);
  for (const part of from.movingParts) {
    const dest = to.moving(spot.motion(part.motion));
    pourSolids(dest.wood, part.wood, spot);
    pourSolids(dest.built, part.built, spot);
    pourWashes(dest.washes, part.washes, spot);
  }
  to.placeAgain([...to.placed, ...from.placed.map((use) => spot.placed(use))]);
}
