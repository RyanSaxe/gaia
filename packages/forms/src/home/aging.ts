// What the years do to a home once it is painted. It is kept within its budget of
// marks, and then its walls lean together and its floors dip, more with every hard
// year.

import { wobble } from "../beds/chance.ts";
import { drawsFrom, noise, totalOf } from "@gaia/numbers";
import { PER_MARK } from "../paint/marks.ts";
import { BAGS, type Paint, type Place } from "../paint/paint.ts";
import { Matrix4, Quaternion, Vector3 } from "../three.ts";
import type { Care } from "./care.ts";
import { type Moves, moveNumbers, moveWashes } from "./moving.ts";
import type { Uses } from "./uses.ts";

/** The marks of a paint that aren't in shared parts. */
const loose = ({ bags }: Paint): number =>
  totalOf(BAGS.map((name) => bags[name].count));

/** Brings a home toward its budget by leaving out leaves evenly, but never more than about two in three. */
export function thinned(
  paints: readonly Paint[],
  uses: Uses,
  budget: number,
  seed: number,
): void {
  const total = totalOf(paints.map(loose)) + uses.marks;
  if (total <= budget) return;
  const over = total - budget * 0.985;
  const leaves =
    totalOf(paints.map(({ bags }) => bags.leaves.count)) + uses.leaves;
  const keep = Math.max(0.35, 1 - (over * 1.02) / leaves);
  const draw = drawsFrom(seed + 990);
  for (const { bags } of paints) {
    bags.leaves.thin(() => draw() < keep, 1 + 0.4 * (1 - keep));
  }
  uses.thin(keep);
}

/** How far a point is moved to learn how the surface under it has turned. */
const NEAR = 0.05;

/** How one house has settled. Everything in it moves as one. */
class Settling {
  readonly #sag: number;
  readonly #lean: readonly [x: number, z: number];
  readonly #o: number;

  constructor(sag: number, seed: number) {
    const draw = drawsFrom(seed + 991);
    this.#sag = sag;
    this.#lean = [wobble(draw, 0.05) * sag, wobble(draw, 0.035) * sag];
    this.#o = draw() * 90;
  }

  /** Moves a point. It is broad and slow, so no wall bends within the width of a brush mark. */
  readonly move: Moves = (of, i) => {
    const [x, y0, z] = [of[i], of[i + 1], of[i + 2]] as [
      number,
      number,
      number,
    ];
    const y = Math.max(0, y0);
    if (y === 0) return;
    const [k, o] = [this.#sag, this.#o];
    const n = noise(x * 0.1 + o, z * 0.1) - 0.5;
    const m = noise(x * 0.1 + o + 20, z * 0.1) - 0.5;
    const [lx, lz] = this.#lean;
    of[i] = x + (lx * y + n * 0.07 * y * (0.3 + k));
    of[i + 2] = z + (lz * y + m * 0.07 * y * (0.3 + k));
    of[i + 1] = y0 - y * 0.1 * (0.25 + k) * (n + 0.12);
  };

  #moved(p: Vector3): Vector3 {
    const of = p.toArray();
    this.move(of, 0);
    return p.fromArray(of);
  }

  /** Moves a mark that lies flat on a surface, and turns it as that surface turns. */
  readonly turn: Moves = (of, i) => {
    const n = new Vector3().fromArray(of, i + 4);
    const dir = new Vector3().fromArray(of, i + 8);
    const off = dir.x * n.x + dir.y * n.y + dir.z * n.z;
    const a = [
      dir.x - off * n.x,
      dir.y - off * n.y,
      dir.z - off * n.z,
    ] as const;
    const long = Math.hypot(...a);
    const at = new Vector3().fromArray(of, i);
    this.move(of, i);
    if (long < 1e-4 || at.y <= 0.1) return;
    const t = new Vector3(a[0] / long, a[1] / long, a[2] / long);
    const b = new Vector3().crossVectors(n, t);
    const now = new Vector3().fromArray(of, i);
    const u = this.#moved(at.clone().addScaledVector(t, NEAR)).sub(now);
    const v = this.#moved(at.clone().addScaledVector(b, NEAR)).sub(now);
    const facing = new Vector3().crossVectors(u, v);
    const size = Math.hypot(facing.x, facing.y, facing.z);
    if (size < 1e-6) return;
    const s = facing.dot(n) < 0 ? -1 / size : 1 / size;
    const wide = Math.hypot(u.x, u.y, u.z);
    const turned = [
      facing.x * s,
      facing.y * s,
      facing.z * s,
      u.x / wide,
      u.y / wide,
      u.z / wide,
    ];
    for (const [k, x] of turned.entries()) of[i + (k < 3 ? 4 : 5) + k] = x;
  };

  /** Moves a part as one. One that lies on a wall or a roof leans and turns with it, as the broad marks do. */
  readonly place = (at: Place): Place => {
    const p = this.#moved(new Vector3(...at.p));
    if (at.bag !== "solids" || typeof at.turn === "number") {
      return { ...at, p: p.toArray() };
    }
    const spin = new Quaternion(...at.turn);
    const beside = (axis: Vector3): Vector3 =>
      this.#moved(
        axis
          .applyQuaternion(spin)
          .multiplyScalar(NEAR)
          .add(new Vector3(...at.p)),
      ).sub(p);
    const x = beside(new Vector3(1, 0, 0)).normalize();
    const y = beside(new Vector3(0, 1, 0));
    const z = new Vector3().crossVectors(x, y).normalize();
    const basis = new Matrix4().makeBasis(
      x,
      new Vector3().crossVectors(z, x),
      z,
    );
    const turn = new Quaternion().setFromRotationMatrix(basis).toArray();
    return { ...at, p: p.toArray(), turn };
  };
}

/** Lets a house settle. */
export function settle(
  paints: readonly Paint[],
  uses: Uses,
  { sag }: Care,
  seed: number,
  isHut: boolean,
): void {
  const settling = new Settling(sag * (isHut ? 0.8 : 1), seed);
  uses.moveFrom(0, settling.place);
  for (const paint of paints) {
    moveWashes(paint, 0, settling.move);
    moveNumbers(paint.built.positions, 3, 0, settling.move);
    moveNumbers(paint.wood.positions, 3, 0, settling.move);
    for (const name of BAGS) {
      const isFlat = name === "solids" || name === "stains";
      const { numbers } = paint.bags[name];
      const move = isFlat ? settling.turn : settling.move;
      moveNumbers(numbers, PER_MARK, 0, move);
    }
  }
}
