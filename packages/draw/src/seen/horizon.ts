// How high the land and the walls of houses stand before the eye, all along the
// picture. What lies whole behind them needn't be drawn.
//
// The picture is parted into columns, and the way ahead into rings. For each column
// and ring it is kept how steep one has to look up to see over all that is nearer than
// the ring. The ground counts as lower than it is, and walls as smaller, so nothing is
// left out that can be seen.

import type { Camera } from "../view/camera.ts";
import { PER_WALL, type Scene } from "./scene.ts";

const COLUMNS = 128;
const RINGS = [
  24, 36, 50, 66, 84, 106, 132, 162, 198, 240, 290, 350, 420, 500, 600, 720,
] as const;
/** The columns reach so much farther to the sides than the picture. */
const WIDER = 1.15;
/** Meters by which the ground counts as lower. */
const LOWER = 2.2;
/** Meters ahead within which the walls of a house are asked. */
const WALLS = { from: 12, to: 160 } as const;
/** Nothing is hidden that is nearer than so many meters, or whose middle is less far ahead. */
const LEAST = { off: 32, ahead: 28 } as const;
/** Meters that a thing counts as higher, and the share by which it counts as wider. */
const HIGHER = 2;
const BROADER = 1.15;
const NOTHING = -1e9;

export class Horizon {
  readonly #scene: Scene;
  readonly #slopes = new Float32Array(COLUMNS * RINGS.length);
  #camera: Camera | undefined;
  #x = 0;
  #y = 0;
  #z = 0;
  /** The way ahead over the ground. The way to the right is (-aheadZ, aheadX). */
  #aheadX = 0;
  #aheadZ = -1;
  /** How far the columns reach to each side, at a meter ahead. */
  #span = 1;

  constructor(scene: Scene) {
    this.#scene = scene;
  }

  /** Looks at all that is before a camera. */
  look(camera: Camera): void {
    if (this.#isAsBefore(camera)) return;
    this.#camera = camera;
    const { at, yaw } = camera.eye;
    const { upright, width, height } = camera.lens;
    [this.#x, this.#y, this.#z] = at;
    this.#aheadX = -Math.sin(yaw);
    this.#aheadZ = -Math.cos(yaw);
    this.#span = Math.tan(upright * 0.5) * (width / height) * WIDER;
    for (let column = 0; column < COLUMNS; column++) this.#overLand(column);
    this.#overWalls();
  }

  #isAsBefore({ eye, lens }: Camera): boolean {
    const before = this.#camera;
    if (before === undefined) return false;
    return (
      eye.at.every((v, a) => v === before.eye.at[a]) &&
      eye.yaw === before.eye.yaw &&
      lens.upright === before.lens.upright &&
      lens.width / lens.height === before.lens.width / before.lens.height
    );
  }

  #overLand(column: number): void {
    const aside = (((column + 0.5) / COLUMNS) * 2 - 1) * this.#span;
    const x = this.#aheadX - this.#aheadZ * aside;
    const z = this.#aheadZ + this.#aheadX * aside;
    const long = 1 / Math.sqrt(x * x + z * z);
    let steepest = NOTHING;
    for (let ring = 0; ring < RINGS.length; ring++) {
      const far = RINGS[ring] as number;
      this.#slopes[ring * COLUMNS + column] = steepest;
      const ground = this.#scene.height(
        this.#x + x * long * far,
        this.#z + z * long * far,
      );
      if (!Number.isFinite(ground)) continue;
      steepest = Math.max(steepest, (ground - LOWER - this.#y) / far);
    }
  }

  #overWalls(): void {
    const scene = this.#scene;
    const [left, right] = [
      scene.fieldAt(this.#x - WALLS.to),
      scene.fieldAt(this.#x + WALLS.to),
    ];
    const [first, last] = [
      scene.fieldAt(this.#z - WALLS.to),
      scene.fieldAt(this.#z + WALLS.to),
    ];
    for (let row = first; row <= last; row++) {
      for (let column = left; column <= right; column++) {
        const walls = scene.field(column, row)?.walls ?? [];
        for (let k = 0; k < walls.length; k += PER_WALL) {
          this.#overWall(walls, k);
        }
      }
    }
  }

  #overWall(walls: readonly number[], k: number): void {
    const of = (i: number): number => walls[k + i] as number;
    const house = this.#ahead(of(0) - this.#x, of(1) - this.#z);
    if (house < WALLS.from || house > WALLS.to) return;
    const [dx, dz] = [of(2) - this.#x, of(3) - this.#z];
    const ahead = this.#ahead(dx, dz);
    const inner = of(4);
    if (ahead <= inner + 6) return;
    const aside = this.#aside(dx, dz);
    const back = Math.sqrt(dx * dx + dz * dz) + of(5);
    const from = Math.max(
      0,
      Math.ceil(this.#columnOf((aside - inner) / (ahead + inner))),
    );
    const to = Math.min(
      COLUMNS - 1,
      Math.floor(this.#columnOf((aside + inner) / (ahead + inner))),
    );
    const slope = (of(6) - this.#y) / back;
    for (let ring = 0; ring < RINGS.length; ring++) {
      if ((RINGS[ring] as number) <= back) continue;
      for (let i = ring * COLUMNS + from; i <= ring * COLUMNS + to; i++) {
        if (slope > (this.#slopes[i] as number)) this.#slopes[i] = slope;
      }
    }
  }

  #ahead(dx: number, dz: number): number {
    return dx * this.#aheadX + dz * this.#aheadZ;
  }

  #aside(dx: number, dz: number): number {
    return dx * -this.#aheadZ + dz * this.#aheadX;
  }

  /** The column at so many meters aside, a meter ahead. */
  #columnOf(aside: number): number {
    return (aside * (0.5 / this.#span) + 0.5) * COLUMNS;
  }

  /** Whether an upright thing about (x, z) is hidden, with all that is lower than `top`. */
  hides(x: number, top: number, z: number, radius: number): boolean {
    const dx = x - this.#x;
    const dz = z - this.#z;
    const ahead = this.#ahead(dx, dz);
    if (ahead <= radius + LEAST.ahead) return false;
    const off = Math.sqrt(dx * dx + dz * dz) - radius;
    if (off < LEAST.off) return false;
    let ring = RINGS.length - 1;
    while (ring > 0 && (RINGS[ring] as number) > off) ring--;
    if (ring === 0) return false;
    const aside = this.#aside(dx, dz);
    const share = 1 / Math.max(1, ahead - radius);
    const wide = radius * BROADER;
    const from = Math.floor(this.#columnOf((aside - wide) * share)) - 1;
    const to = Math.ceil(this.#columnOf((aside + wide) * share)) + 1;
    return this.#isUnder(
      ring,
      Math.max(0, from),
      Math.min(COLUMNS - 1, to),
      (top + HIGHER - this.#y) / off,
    );
  }

  #isUnder(ring: number, from: number, to: number, slope: number): boolean {
    if (from > to) return false;
    for (let i = ring * COLUMNS + from; i <= ring * COLUMNS + to; i++) {
      if ((this.#slopes[i] as number) <= slope) return false;
    }
    return true;
  }
}
