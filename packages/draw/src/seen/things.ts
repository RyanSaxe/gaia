// Which things are seen, and how: one by one, as part of their cell, or both.

import { isInside } from "../view/camera.ts";
import { type BuildFacts, isHouse, isWithCell } from "./facts.ts";
import { Groups } from "./groups.ts";
import { PER_PLACE, type Scene } from "./scene.ts";
import { EASE, earlyFrom } from "./takeover.ts";
import { type View, isBoxHidden, isBoxInside, isBoxWhole } from "./view.ts";

/** Whoever stands so close to a thing sees it, wherever they look. */
const BESIDE = 6;
/** Meters that a ball is wider than what is in it. */
const SPARE = { thing: 1.5, limbs: 0.5 } as const;

/** Where a thing stands, and how large it is there. */
interface Place {
  x: number;
  y: number;
  z: number;
  scale: number;
  radius: number;
  height: number;
}

function distance({ camera }: View, { x, y, z }: Place): number {
  const { at } = camera.eye;
  const dx = x - at[0];
  const dy = y - at[1];
  const dz = z - at[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export class Things {
  readonly #scene: Scene;
  /** Things that are drawn one by one. */
  readonly near: Groups;
  /** Things in cells that are drawn as a whole. */
  readonly far: Groups;
  /** Those of them whose limbs may be seen. */
  readonly limbs: Groups;
  /** The place of the thing that is asked about. */
  readonly #at: Place = { x: 0, y: 0, z: 0, scale: 1, radius: 0, height: 0 };

  /** Whether all that is asked about just now lies in the picture, so that nobody has to ask it of each thing. */
  #isInView = false;
  /** Whether all of it is hidden. */
  #isHidden = false;

  constructor(scene: Scene) {
    this.#scene = scene;
    this.near = new Groups(scene.builds);
    this.far = new Groups(scene.builds);
    this.limbs = new Groups(scene.builds);
  }

  /** `isWhole` says for each cell whether it is drawn as a whole. */
  find(view: View, isWhole: Uint8Array): void {
    const all = [this.near, this.far, this.limbs];
    for (const groups of all) groups.begin();
    for (const { box, fields } of this.#scene.blocks) {
      if (!isBoxInside(view.camera.planes, box)) continue;
      for (const field of fields) {
        if (!isBoxInside(view.camera.planes, field.box)) continue;
        this.#isInView = isBoxWhole(view.camera.planes, field.box);
        this.#isHidden = isBoxHidden(view, field.box);
        for (const thing of field.things) this.#ask(view, thing, isWhole);
      }
    }
    for (const groups of all) groups.sort();
  }

  #ask(view: View, thing: number, isWhole: Uint8Array): void {
    const { buildOf, cellOf, builds } = this.#scene;
    const number = buildOf[thing] as number;
    const build = builds[number] as BuildFacts;
    const cell = cellOf[thing] as number;
    const at = this.#placeOf(thing);
    const isFar = isWhole[cell] === 1;
    const isAlone = !isFar || this.#isBesideCell(view, build);
    if (!isAlone && build.limbs === undefined) return;
    const off = distance(view, at);
    if (!this.#isInPicture(view, off)) return;
    const isHidden = this.#isBehind(view, off);
    if (isFar) this.#askLimbs(view, thing, off, isHidden);
    if (!isAlone || this.#isTooSmall(view, build, off)) return;
    const groups = isFar ? this.far : this.near;
    groups.reckon(number, off, at.scale);
    if (!isHidden) groups.add(number, thing, this.#isShared(build, cell));
  }

  #askLimbs(view: View, thing: number, off: number, isHidden: boolean): void {
    const { buildOf, builds } = this.#scene;
    const number = buildOf[thing] as number;
    const build = builds[number] as BuildFacts;
    if (!this.#hasLimbsInPicture(view, build)) return;
    this.limbs.reckon(number, off, this.#at.scale);
    if (isHidden || this.#areLimbsBehind(view, build)) return;
    this.limbs.add(number, thing, false);
  }

  /** Whether the cell of a thing draws some of it while the thing is still drawn by itself. */
  #isShared({ kind }: BuildFacts, cell: number): boolean {
    return !isWithCell(kind) && this.#scene.cells[cell]?.hasRest === true;
  }

  #placeOf(thing: number): Place {
    const { places } = this.#scene;
    const first = thing * PER_PLACE;
    const at = this.#at;
    at.x = places[first] as number;
    at.y = places[first + 1] as number;
    at.z = places[first + 2] as number;
    at.scale = places[first + 3] as number;
    at.radius = places[first + 4] as number;
    at.height = places[first + 5] as number;
    return at;
  }

  /** Whether something of a thing is drawn beside its cell: what no cell draws, and marks that are still going out. */
  #isBesideCell({ camera }: View, build: BuildFacts): boolean {
    if (build.hasSurfaces || build.hasSoft) return true;
    if (isWithCell(build.kind)) return false;
    const { x, z, scale } = this.#at;
    const [ex, , ez] = camera.eye.at;
    const reach = (build.radius + build.height) * scale;
    return Math.hypot(x - ex, z - ez) - reach < earlyFrom(camera) * EASE.to;
  }

  #isInPicture({ camera }: View, off: number): boolean {
    const { x, y, z, radius, height } = this.#at;
    if (this.#isInView || off <= radius + BESIDE) return true;
    const half = height * 0.5;
    const ball = Math.sqrt(radius * radius + half * half) + SPARE.thing;
    return isInside(camera.planes, x, y + half, z, ball);
  }

  #isBehind({ horizon }: View, off: number): boolean {
    const { x, y, z, radius, height } = this.#at;
    if (off <= radius + BESIDE) return false;
    return this.#isHidden || horizon.hides(x, y + height, z, radius);
  }

  #hasLimbsInPicture({ camera }: View, { limbs }: BuildFacts): boolean {
    if (limbs === undefined) return false;
    if (this.#isInView) return true;
    const { x, y, z, scale } = this.#at;
    const half = (limbs.height * scale) / 2;
    const ball = Math.hypot(limbs.radius * scale + SPARE.limbs, half);
    return isInside(camera.planes, x, y + half, z, ball + SPARE.limbs);
  }

  /** The crown of a tree is wider and higher than its limbs, so it may be seen when they are not. */
  #areLimbsBehind({ horizon }: View, { limbs }: BuildFacts): boolean {
    if (limbs === undefined) return false;
    const { x, y, z, scale } = this.#at;
    const radius = limbs.radius * scale + SPARE.limbs;
    return horizon.hides(x, y + limbs.height * scale, z, radius);
  }

  /** Low things leave when all of them is less than a pixel high. At three pixels a whole bed of flowers would still be seen to go. */
  #isTooSmall({ camera }: View, { kind }: BuildFacts, off: number): boolean {
    if (isHouse(kind) || kind === "tree") return false;
    const { radius, height } = this.#at;
    const pixels = camera.pixels / camera.lens.fine;
    return (height * pixels) / Math.max(1, off - radius) < 1;
  }
}
