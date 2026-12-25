// The bones of a roof. Through a hole one sees whole pairs, still pegged to each
// other at the ridge. Where the roof has gone, a pair stands only if both its feet
// still rest on a wall, and pairs hold a ridge beam between them. The rest have come
// down and lean into the room.

import { type Vec3, clamp, drawsFrom, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import type { Joiner } from "./joiner.ts";
import type { Site } from "./site.ts";
import { steps } from "./space.ts";
import { oak } from "./timber.ts";
import type { Side, Slope, Span } from "./volumes.ts";
import type { Wall } from "./walls.ts";

/** Meters from one pair to the next. */
const GAP = 0.72;
const TONE = -0.21;

class Rafters {
  readonly #site: Site;
  readonly #v: Span;
  readonly #joiner: Joiner;
  /** How far below the roof they lie. */
  readonly #deep: number;
  readonly #isFallen: boolean;

  constructor(site: Site, v: Span) {
    this.#site = site;
    this.#v = v;
    this.#joiner = site.joiner(v.frame);
    this.#deep = v.thick + 0.1 + site.care.sag * 0.1;
    this.#isFallen = site.ruinOf(v).gone >= 0.75;
  }

  #at(s: Side, k: number, z: number): Vec3 {
    const v = this.#v;
    const { reach } = v.slopes[s] as Slope;
    return [s * reach * k, v.onSlope(s, k) - this.#deep, z];
  }

  #isHidden(p: Vec3): boolean {
    return this.#site.hides(this.#joiner.at(...p), this.#v, -0.1);
  }

  /** One pair of long timbers, each as far as it runs clear of the roofs that lean on this one. */
  #pair(z: number): void {
    const v = this.#v;
    for (const s of v.sides) {
      const { reach } = v.slopes[s] as Slope;
      const foot = v.wide[s] / reach + 0.03;
      const points = steps(14, (k) => this.#at(s, lerp(foot, 0.01, k), z));
      const from = points.map((p) => this.#isHidden(p)).lastIndexOf(true) + 1;
      // Where the end is hipped, the short ones stop at the hip.
      const path = points.slice(from).filter((p) => {
        const end = v.end(z < 0 ? -1 : 1, Math.abs(p[0]) / reach);
        return Math.abs(z) < end - 0.12;
      });
      const [a, b] = [path[0], path.at(-1)];
      if (path.length <= 3 || a === undefined || b === undefined) continue;
      const how = { path, taper: 0.92, tone: TONE, seed: s };
      oak(this.#site, this.#joiner, a, b, 0.13, how);
    }
    if (v.sides.length !== 2 || !this.#isFallen) return;
    const [a, b] = [this.#at(-1, 0.52, z + 0.1), this.#at(1, 0.52, z + 0.1)];
    const how = { bow: 0.02, taper: 0.95, tone: TONE };
    oak(this.#site, this.#joiner, a, b, 0.11, how);
  }

  get #count(): number {
    return Math.max(2, Math.round((this.#v.l - 0.4) / GAP));
  }

  /** Every pair, for a roof with holes. */
  all(): void {
    const { l } = this.#v;
    for (const z of steps(this.#count, (k) =>
      lerp(-l / 2 + 0.2, l / 2 - 0.2, k),
    )) {
      this.#pair(z);
    }
  }

  #wall(is: (wall: Wall) => boolean): Wall | undefined {
    return this.#site.walls.find((w) => w.volume === this.#v && is(w));
  }

  /** Whether the wall under a foot still carries it. */
  #isHeld(s: Side, z: number): boolean {
    const { l } = this.#v;
    const wall = this.#wall(({ side }) => side === s);
    if (wall === undefined) return false;
    const x = clamp(-s * z, -l / 2 + 0.05, l / 2 - 0.05);
    return wall.line(x) > wall.top(x) - 0.4;
  }

  /** Whether a pair would still stand there. */
  #stands(z: number): boolean {
    return ([-1, 1] as const).every(
      (s) => this.#isHeld(s, z) && !this.#isHidden(this.#at(s, 0.3, z)),
    );
  }

  /** Where pairs still stand. Neighbors stand or fall together. */
  #standing(): number[] {
    const { l, sides } = this.#v;
    if (sides.length !== 2) return [];
    const good: number[] = [];
    for (const z of steps(this.#count, (k) =>
      lerp(-l / 2 + 0.35, l / 2 - 0.35, k),
    )) {
      const last = good.at(-1) ?? z;
      if (this.#stands(z) && z - last < GAP * 1.5) good.push(z);
    }
    const { up = { [-1]: false, 1: false } } = this.#site.ruinOf(this.#v);
    return !up[-1] && up[1] ? good.toReversed() : good;
  }

  /** The pairs that a standing gable has kept beside it, and the ridge beam between them. Pairs alone on a low wall would look like a swing. */
  kept(): readonly number[] {
    const v = this.#v;
    const good = this.#standing();
    const [first] = good;
    if (first === undefined || good.length < 2) return [];
    const end = first < 0 ? -1 : 1;
    const gable = this.#wall((w) => w.end === end);
    const isNear = Math.abs(first) > v.l / 2 - 1.2 && gable?.isGable === true;
    if (!isNear || gable.line(0) <= gable.top(0) - 0.35) return [];
    const near = good.slice(0, 3);
    for (const z of near) this.#pair(z);
    const y = v.top - this.#deep;
    oak(
      this.#site,
      this.#joiner,
      [0, y - 0.02, end * (v.l / 2 - 0.05)],
      [0, y - 0.06, (near.at(-1) as number) - end * 0.4],
      0.15,
      { bow: 0.01, taper: 0.9, isSplit: true, tone: TONE },
    );
    return near;
  }

  /** Those that have fallen: a foot on the floor of the room, the other end on the broken top of a wall. */
  fallen(kept: readonly number[], draw: Draw): void {
    const { sides, w, l } = this.#v;
    for (const s of sides) {
      const wall = this.#wall(({ side }) => side === s);
      if (wall?.runs === undefined || w < 2) continue;
      for (let i = 0; i < (l > 5 ? 2 : 1); i++) {
        const z = (draw() - 0.5) * (l - 1.4);
        const x = clamp(-s * z, -l / 2, l / 2);
        if (!canCarry(wall, x) || draw() < 0.25) continue;
        if (kept.some((g) => Math.abs(g - z) < 0.8)) continue;
        this.#lean(s, wall.line(x), z, draw);
      }
    }
  }

  #lean(s: Side, y: number, z: number, draw: Draw): void {
    const { w, wide } = this.#v;
    const far = Math.min(w * 0.7, 0.8 + y * (0.7 + 0.5 * draw()));
    oak(
      this.#site,
      this.#joiner,
      [s * (wide[s] - 0.34 - far), 0.05, z + wobble(draw, 1.6)],
      [s * (wide[s] - 0.05), y + 0.14, z],
      0.17,
      { isSplit: draw() < 0.7, bow: 0.05 },
    );
  }
}

/** Whether the broken top of a wall is wide and low enough for a timber to have come to rest on it. */
function canCarry({ isOn, line }: Wall, x: number): boolean {
  const y = line(x);
  return isOn(x - 0.3) && isOn(x + 0.3) && y >= 0.8 && y <= 3;
}

export function rafters(site: Site, v: Span, seed: number): void {
  const work = new Rafters(site, v);
  if (site.ruinOf(v).gone < 0.75) work.all();
  else work.fallen(work.kept(), drawsFrom(seed + 81));
}
