// The stones a wall stands on, and the timbers in it: a post at each corner and a
// beam under a gable, and a whole frame where the home is a framed one.

import { type Vec3, lerp } from "@gaia/numbers";
import { R } from "../paint/light.ts";
import type { Matrix4 } from "../three.ts";
import type { Seen } from "./coat.ts";
import { footOf, isLushOf } from "./creeper.ts";
import type { Joiner } from "./joiner.ts";
import { masonry } from "./masonry.ts";
import type { Hole, Site } from "./site.ts";
import { SIDES } from "./volumes.ts";
import type { Wall } from "./walls.ts";

/** Old frames stand dark in their plaster. */
const OAK = -0.15;

/** Lays the rubble that shows through at the foot: a few stones picked out in loose groups, never all of them. `gap` is the middle of a door and half its width. */
export function footing(
  site: Site,
  frame: Matrix4,
  w: number,
  isSeen: Seen,
  [gx, gw]: readonly [number, number] = [99, 0],
): void {
  const foot = footOf(site);
  if (foot === 0) return;
  const joiner = site.joiner(frame);
  const isLogs = site.t.coat === "logs";
  const [from, to] = [-w / 2 - 0.07, w / 2 + 0.07];
  const ends =
    Math.abs(gx) < w / 2
      ? [
          [from, gx - gw],
          [gx + gw, to],
        ]
      : [[from, to]];
  for (const [a, b] of ends as [number, number][]) {
    const isHidden = [0.1, 0.5, 0.9].every(
      (k) => !isSeen(joiner.at(lerp(a, b, k), foot * 0.7, 0.1)),
    );
    if (b - a < 0.08 || isHidden) continue;
    const c = (a + b) / 2;
    const base: Vec3 = [b - a, foot + 1.3, 0.16];
    joiner.box([c, (foot - 1.3) / 2, 0], base, R.stone, -0.1);
    if (isLogs) continue;
    joiner.box([c, foot + 0.02, 0.03], [b - a, 0.07, 0.2], R.stone, 0.02);
  }
  masonry(
    site,
    {
      frame,
      x: [-w / 2, w / 2],
      y: [-0.05, foot],
      z: 0.086,
      seed: site.seed + Math.trunc(frame.elements[12] * 10),
    },
    {
      ...(isLogs
        ? { course: 0.2, long: 0.36, draw: 1 }
        : { course: 0.14, long: 0.3, draw: 0.62 }),
      tone: -0.09,
      keep: (x, y) =>
        Math.abs(x - gx) > gw + 0.2 && isSeen(joiner.at(x, y, 0.05)),
    },
  );
}

class Framing {
  readonly #site: Site;
  readonly #wall: Wall;
  readonly #joiner: Joiner;
  readonly #isRuin: boolean;
  readonly #foot: number;
  readonly #holes: readonly Hole[];

  constructor(site: Site, wall: Wall) {
    this.#site = site;
    this.#wall = wall;
    this.#joiner = site.joiner(wall.frame);
    this.#isRuin = site.isBroken(wall.volume);
    this.#foot = footOf(site);
    this.#holes = site.holesIn(wall);
  }

  #isHidden(x: number, y: number, z: number): boolean {
    return this.#site.hides(this.#joiner.at(x, y, z), this.#wall.volume);
  }

  /** How high the posts at the corners go. */
  get #tall(): number {
    const { w, line, volume } = this.#wall;
    const inner = Math.min(line(w / 2 - 0.4), line(0.4 - w / 2)) + 0.3;
    return Math.min(volume.h, line(w / 2), this.#isRuin ? inner : 99);
  }

  /** The lowest a wall is about a place. A broken one goes down on either side of it. */
  #lineAbout(x: number): number {
    const { line } = this.#wall;
    if (!this.#isRuin) return line(x);
    return Math.min(line(x), line(x - 0.3), line(x + 0.3));
  }

  /** A beam across the whole wall. It is laid in lengths, so none runs on through another part of the house. */
  #beam(y: number, h: number): void {
    const { w } = this.#wall;
    if (this.#isHidden(-w / 2, y, 0.1) && this.#isHidden(w / 2, y, 0.1)) return;
    const n = Math.max(1, Math.round(w / (this.#isRuin ? 0.35 : 1.2)));
    for (let i = 0; i < n; i++) {
      const c = -w / 2 + (w * (i + 0.5)) / n;
      if (y > this.#lineAbout(c) - 0.1 || this.#isHidden(c, y, 0.1)) continue;
      const size: Vec3 = [w / n + 0.01, h, 0.1];
      this.#joiner.box([c, y, 0.03], size, R.timber, OAK);
    }
  }

  #post(x: number, y0: number, y1: number, w: number): void {
    const y = (y0 + y1) / 2;
    if (y1 - y0 <= 0.3 || this.#isHidden(x, y, 0.1)) return;
    this.#joiner.box([x, y, 0.03], [w, y1 - y0, 0.1], R.timber, OAK);
  }

  /** The boards that close the corners of a boarded wall. */
  trim(): void {
    const { w, isGable, volume } = this.#wall;
    const { t, care } = this.#site;
    const isRough = volume.skin === "rough";
    const foot = this.#foot;
    const tall = this.#tall;
    if (tall > foot + 0.3) {
      for (const s of SIDES) {
        const at: Vec3 = [s * (w / 2 - 0.05), (foot + tall) / 2, 0.02];
        const row = isRough ? R.timber : t.sash;
        const size: Vec3 = [0.14, tall - foot, 0.09];
        this.#joiner.box(at, size, row, -0.16 * care.worn);
      }
    }
    if (isGable && !isRough) this.#beam(volume.h + 0.04, 0.14);
  }

  corners(): void {
    const { w, isGable, volume, line } = this.#wall;
    for (const s of SIDES) {
      const x = s * (w / 2 - 0.08);
      this.#post(x, this.#foot, Math.min(this.#tall, line(x)), 0.17);
    }
    if (isGable) this.#beam(volume.h + 0.06, 0.17);
  }

  /** The whole frame of a framed wall: beams at its floors, posts between them, and braces. */
  frame(): void {
    const { w, volume } = this.#wall;
    const { floor } = this.#site.t;
    const floors = [this.#foot];
    for (let y = floor + 0.2; y < volume.h - 1; y += floor) floors.push(y);
    floors.push(volume.h);
    for (const y of floors.slice(1, -1)) this.#beam(y, 0.19);
    const n = Math.max(2, Math.round(w / 1.15));
    for (const [f, y] of floors.entries()) {
      for (let j = 1; j < n; j++) {
        this.#stud((j / n - 0.5) * w, y, floors[f + 1]);
      }
    }
    for (const s of SIDES) {
      for (const [f, y] of floors.entries()) {
        const above = floors[f + 1];
        if (above === undefined) continue;
        this.#brace(
          [s * (w / 2 - 0.12), y + 0.12, 0.03],
          [s * (w / 2 - w / n), above + 0.03, 0.03],
        );
      }
    }
  }

  /** A post between two floors. It stops at the sill of a window and goes on from its head. */
  #stud(x: number, a: number, above: number | undefined): void {
    const { line, isGable } = this.#wall;
    const b = Math.min(line(x) - 0.08, above ?? (isGable ? 99 : 0));
    if (b - a < 0.5) return;
    const hole = this.#holes.find(
      (o) => Math.abs(o.x - x) < o.w / 2 + 0.05 && a < o.y + o.h && b > o.y,
    );
    if (hole === undefined) this.#post(x, a, b, 0.13);
    else {
      this.#post(x, a, hole.y, 0.13);
      this.#post(x, hole.y + hole.h, b, 0.13);
    }
  }

  #brace(a: Vec3, b: Vec3): void {
    const x = (a[0] + b[0]) / 2;
    const isBlocked = this.#holes.some(
      (o) =>
        Math.abs(o.x - x) < o.w / 2 + 0.05 && a[1] < o.y + o.h && b[1] > o.y,
    );
    if (b[1] >= this.#wall.line(b[0]) || isBlocked) return;
    if (this.#isHidden(...a) || this.#isHidden(...b)) return;
    this.#joiner.bar(a, b, 0.12, R.timber, OAK, 0.09);
  }
}

export function timbers(site: Site, wall: Wall): void {
  const { t } = site;
  const framing = new Framing(site, wall);
  if (t.coat === "boards" && wall.coat === "boards") {
    framing.trim();
    return;
  }
  const isPlain = t.cover === "pantile" || t.cover === "thatch";
  if (wall.coat !== "plaster" || isPlain) return;
  framing.corners();
  if (t.framed && !(isLushOf(site) && wall.isGable)) framing.frame();
}
