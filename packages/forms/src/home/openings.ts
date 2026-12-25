// Where windows and doors may stand on a wall, and what fills each wall.

import { type Draw, wobble } from "../beds/chance.ts";
import { drawsFrom } from "@gaia/numbers";
import { doorway } from "./door.ts";
import type { Roofed, Site } from "./site.ts";
import { Vector3 } from "../three.ts";
import {
  type Glazed,
  type Opening,
  type State,
  breadthOf,
  glaze,
} from "./window.ts";
import type { Slope } from "./volumes.ts";
import type { Wall } from "./walls.ts";

/** A place on a wall. */
export interface Spot {
  readonly wall: Wall;
  readonly x: number;
}

export class Openings {
  readonly #site: Site;
  readonly #roofs: readonly Roofed[];
  /** Whether a failing house has the one room yet that is still lived in. */
  #hasLastRoom = false;

  constructor(site: Site, roofs: readonly Roofed[]) {
    this.#site = site;
    this.#roofs = roofs;
  }

  /** Whether a piece of a wall is free: under the roof line, outside the other volumes, not cut by a lower roof, and clear of other openings. */
  isFree(wall: Wall, at: Opening): boolean {
    const { x, y, w, h } = at;
    if (Math.abs(x) + w / 2 > wall.w / 2 - 0.22) return false;
    const top = Math.min(wall.top(x - w / 2), wall.top(x + w / 2));
    if (y + h > top - 0.16 || this.#isTaken(wall, at)) return false;
    // Doors may stand close under an eave.
    const isPane = h < 1.9;
    const heights = [-0.1, 0.5, 1, ...(isPane ? [1 + 0.12 / h] : [])];
    const joiner = this.#site.joiner(wall.frame);
    const points = [-1, 0, 1].flatMap((a) =>
      heights.map((b) => joiner.at(x + (a * w) / 2, y + b * h, 0.22)),
    );
    if (points.some((p) => this.#site.hides(p, undefined, 0.12))) return false;
    if (isPane && this.#isSunk(wall, at)) return false;
    return !this.#roofs.some((roof) => {
      if (roof === wall.volume) return false;
      const signs = points.map((p) => {
        const q = new Vector3(...p).applyMatrix4(roof.back);
        const high = roof.roofY(q.x, q.z);
        if (high < 0) return 0;
        if (isPane && Math.abs(p[1] - high) < 0.16) return Number.NaN;
        return Math.sign(p[1] - high);
      });
      return (
        signs.some(Number.isNaN) ||
        (signs.some((s) => s > 0) && signs.some((s) => s < 0))
      );
    });
  }

  #isTaken(wall: Wall, { x, y, w, h }: Opening): boolean {
    return this.#site
      .holesIn(wall)
      .some(
        (o) =>
          Math.abs(o.x - x) < (o.w + w) / 2 + 0.08 &&
          y < o.y + o.h + 0.1 &&
          o.y < y + h + 0.1,
      );
  }

  /** Whether it is sunk in a wall that stands a hand before this one. */
  #isSunk(wall: Wall, { x, y, w, h }: Opening): boolean {
    const joiner = this.#site.joiner(wall.frame);
    return [-0.5, 0, 0.5].some((a) =>
      [0.05, 0.5, 0.95].some((b) =>
        this.#site.hides(
          joiner.at(x + a * w, y + b * h, 0.02),
          wall.volume,
          0.04,
        ),
      ),
    );
  }

  /** Tries a window on a wall, and leaves it out where it cannot stand. Gives back whether it stands. */
  put(wall: Wall, asked: Opening, how: Glazed = {}): boolean {
    const at = this.#belowEave(wall, asked);
    const { x, y, w, h } = at;
    // No slits under an eave.
    if (h < 0.36 || (h < 0.72 && w > 0.8)) return false;
    const wide = how.isSnug === true ? w : breadthOf(w, how);
    if (!this.isFree(wall, { x, y, w: wide, h })) {
      if (how.shutter === undefined) return false;
      return this.put(wall, at, { ...how, shutter: undefined });
    }
    glaze(this.#site, wall.frame, at, how, this.#stateOf(wall, at), wall);
    return true;
  }

  /** Keeps the head of a window in sight below the eave, its cut edge and its sag included. The window moves down a little first, and then it is made lower. */
  #belowEave({ volume, side }: Wall, at: Opening): Opening {
    if (volume.round || side === undefined) return at;
    const { t, care } = this.#site;
    const slope = volume.slopes[side] as Slope;
    const edge = (t.cover === "thatch" ? 0.6 : 0.8) * volume.thick;
    const lid = slope.eave - edge - 0.1 * (0.55 + 1.3 * care.sag) - 0.02;
    const { y: asked, h } = at;
    const y =
      asked + h > lid ? Math.max(Math.min(asked, 0.62), lid - h) : asked;
    return { ...at, y, h: Math.min(h, lid - y) };
  }

  #stateOf(wall: Wall, { x, y }: Opening): State {
    const { care, seed } = this.#site;
    const { elements: e } = wall.frame;
    const isBroken = this.#site.isBroken(wall.volume);
    const draw = drawsFrom(
      seed + Math.round((x + e[12]) * 31 + y * 17 + e[14] * 13),
    );
    const isFailing = care.broken > 0.2 && care.broken < 0.8;
    if (isFailing && y < 1.6 && !isBroken && !this.#hasLastRoom) {
      this.#hasLastRoom = true;
      return "whole";
    }
    if (isBroken) return "hole";
    if (care.broken > 0.2) return pickState(draw, 0.4, 0.75, 1);
    return care.worn > 0.4 ? pickState(draw, 0.1, 0.08, 0.8) : "whole";
  }

  /** The door of the kitchen, for every house is lived in from behind too. */
  kitchenDoor(): Spot | undefined {
    const site = this.#site;
    if (site.isHut) return undefined;
    const back = site.walls
      .filter(
        ({ n, volume, w, top }) =>
          n[2] < -0.9 &&
          volume.hasOwnRoof &&
          volume.skin === "wall" &&
          w > 2.6 &&
          top(0) > 2.5,
      )
      .toSorted((a, b) => b.w - a.w);
    for (const wall of back) {
      const x = [0.3, -0.3, 0.14, -0.14, 0, 0.4, -0.4]
        .map((k) => k * wall.w)
        .find((k) => this.isFree(wall, { x: k, y: 0.15, w: 1.3, h: 2.05 }));
      if (x === undefined) continue;
      const size = { wide: 0.88, tall: 1.96, row: site.like.barn };
      doorway(site, wall, { x, sill: 0.13, ...size });
      return { wall, x };
    }
    return undefined;
  }

  /** Fills every wall with what it can hold. The gable that faces the garden gets the best windows. */
  fill(): void {
    for (const wall of this.#site.walls) this.#fillWall(wall);
  }

  #fillWall(wall: Wall): void {
    const { seed, like, isHut } = this.#site;
    const { volume: v } = wall;
    const { elements: e } = wall.frame;
    const isFront = wall.n[2] > 0.9;
    const draw = drawsFrom(
      seed * 3 + Math.round(e[12] * 17 + e[14] * 31 + wall.w * 7),
    );
    const hasShutters = like.shutter !== undefined && draw() < 0.75;
    const shutter = hasShutters ? like.shutter : undefined;
    const dressing = { draw, shutter, isFront };
    if (isHut) this.#fillHut(wall, isFront);
    else if (v.skin === "rough") this.#fillShed(wall, isFront);
    else if (!v.hasOwnRoof && isFront) this.#fillRoom(wall, draw);
    else if (wall.isGable) this.#fillGable(wall, dressing);
    else this.#fillSide(wall, dressing);
  }

  #fillHut(wall: Wall, isFront: boolean): void {
    const { plan, t, care } = this.#site;
    const isSmall = true;
    const isKept = care.tended > 0.5;
    const [first, second] = t.kinds;
    if (isFront && plan.hasLoft) {
      const hatch = { x: 0, y: 2.45, w: 0.62, h: 0.8 };
      this.put(wall, hatch, { kind: second, ny: 2, hasBox: isKept, isSmall });
    }
    if (isFront && wall.isGable && !plan.hasLoft) {
      const eye = { x: 0, y: 2.15, w: 0.36, h: 0.36 };
      this.put(wall, eye, { kind: "round", isSmall });
    }
    const beside = (plan.door.x > 0 ? -1 : 1) * wall.w * 0.24;
    this.put(
      wall,
      {
        x: isFront ? beside : 0,
        y: 0.95,
        w: Math.min(0.72, wall.w * 0.3),
        h: 0.72,
      },
      { kind: first, ny: 2, isSmall, hasBox: isFront && isKept },
    );
  }

  #fillShed(wall: Wall, isFront: boolean): void {
    const site = this.#site;
    const { volume: v } = wall;
    if (!v.round && v.isBarn && isFront) {
      const tall = Math.min(2.1, wall.top(0) - 0.35);
      if (this.isFree(wall, { x: 0, y: 0.2, w: 2, h: tall })) {
        const door = { x: 0, sill: 0.08, wide: 1.9, tall };
        doorway(site, wall, { ...door, row: site.like.barn, isBarn: true });
      }
    } else if (wall.isGable) {
      this.put(wall, { x: 0, y: 0.95, w: 0.75, h: 0.8 }, { ny: 2 });
    }
    if (wall.isGable) {
      this.put(wall, { x: 0, y: v.h + 0.25, w: 0.5, h: 0.55 }, { ny: 2 });
    }
  }

  /** A row of old sashes, frame to frame, one of them propped open. */
  #fillRoom(wall: Wall, draw: Draw): void {
    const n = Math.max(2, Math.floor((wall.w - 0.5) / 1.22));
    const open = Math.trunc(draw() * n);
    const isLived = this.#site.care.tended > 0.3;
    for (let i = 0; i < n; i++) {
      this.put(
        wall,
        { x: (i - (n - 1) / 2) * 1.22, y: 0.78, w: 1.05, h: 1.16 },
        {
          nx: 4,
          ny: 3,
          kind: i === open && isLived ? "awning" : "casement",
          isSnug: true,
        },
      );
    }
  }

  /** Whether a sill has a box of flowers. Most have one on a house somebody loves, and some on one that is only looked after. */
  #blooms(draw: Draw, share: number): boolean {
    const { tended } = this.#site.care;
    const much = tended > 0.3 ? 0.55 : 0;
    return draw() < share * (tended > 0.8 ? 1.4 : much);
  }

  /** How many storeys of windows a wall has room for. */
  #floorsUnder(eaves: number): number {
    return Math.max(1, Math.round((eaves - 0.3) / this.#site.t.floor));
  }

  #fillGable(wall: Wall, dressing: Dressing): void {
    const { t } = this.#site;
    const [first, second] = t.kinds;
    const { draw, shutter, isFront } = dressing;
    const isWide = wall.w > 4.6;
    const floors = this.#floorsUnder(wall.volume.h);
    // Under the peak first, and then the floors below.
    this.#fillPeak(wall, dressing, floors > 1 ? 0.35 : 0.55);
    const across = isWide ? [-1, 1] : [0];
    for (let f = floors - 1; f >= 1; f--) {
      for (const s of across) {
        const x = s * wall.w * 0.24;
        const at = { x, y: 0.9 + f * t.floor, w: isWide ? 0.95 : 1.05, h: 1.3 };
        this.put(wall, at, {
          kind: second,
          shutter: isWide ? undefined : shutter,
          hasBox: this.#blooms(draw, 0.6),
        });
      }
    }
    for (const s of across) {
      const x = s * wall.w * 0.235;
      const at = { x, y: 0.84, w: isWide ? 1.1 : 1.25, h: 1.42 };
      const [kind, share] = isFront ? [first, 0.8] : [second, 0.3];
      this.put(wall, at, { kind, hasBox: this.#blooms(draw, share) });
    }
  }

  #fillPeak(
    wall: Wall,
    { draw, shutter, isFront }: Dressing,
    over: number,
  ): void {
    const { t, care } = this.#site;
    const { h } = wall.volume;
    const isWide = wall.w > 4.6;
    const y = h + over;
    const size = isWide ? { w: 1.05, h: 1.42 } : { w: 0.8, h: 1.1 };
    const isBest = isFront && care.tended > 0.5 && draw() < 0.7;
    const stands = this.put(
      wall,
      { x: 0, y, ...size },
      isBest
        ? { kind: "open", hasBox: true }
        : {
            kind: t.kinds[1],
            shutter: isWide ? shutter : undefined,
            hasBox: this.#blooms(draw, 0.7),
          },
    );
    if (!stands) {
      this.put(wall, { x: 0, y: h + 0.15, w: 0.6, h: 0.7 }, { ny: 2 });
    }
    const eye = { x: 0, y: y + 2.35, w: 0.55, h: 0.55 };
    this.put(wall, eye, { kind: "round" });
  }

  #fillSide(wall: Wall, dressing: Dressing): void {
    const { volume: v, side } = wall;
    const under = v.round || side === undefined ? v.h : v.eaves[side];
    const floors = this.#floorsUnder(Math.min(under, wall.top(0)));
    const { draw } = dressing;
    const n = Math.max(1, Math.floor(wall.w / 2.5));
    for (let i = 0; i < n; i++) {
      const even = ((i + 0.5) / n - 0.5) * (wall.w - 0.6);
      this.#fillBay(wall, even + wobble(draw, 0.3), floors, dressing);
    }
  }

  /** The windows over each other at one place of a wall. */
  #fillBay(
    wall: Wall,
    x: number,
    floors: number,
    { draw, shutter, isFront }: Dressing,
  ): void {
    const { t } = this.#site;
    const [first, second] = t.kinds;
    const top = wall.top(x);
    const isWide = isFront && t.cover !== "pantile" && t.coat !== "stone";
    const h = Math.min(1.3, top - 1.15);
    this.put(
      wall,
      { x, y: 0.86, w: isWide ? 1.4 : 1.05, h },
      {
        kind: first === "lattice" && !isWide ? "casement" : first,
        nx: isWide ? 3 : 2,
        ny: 2,
        shutter: isWide ? undefined : shutter,
        hasBox: this.#blooms(draw, isFront ? 0.55 : 0.3),
      },
    );
    for (let f = 1; f < floors; f++) {
      const up = f * t.floor;
      const at = { x, y: 0.9 + up, w: 0.95, h: Math.min(1.25, top - 1.2 - up) };
      const hasBox = this.#blooms(draw, 0.4);
      this.put(wall, at, { kind: second, shutter, hasBox });
    }
  }
}

/** How the windows of one wall are dressed. */
interface Dressing {
  readonly draw: Draw;
  readonly shutter: number | undefined;
  readonly isFront: boolean;
}

/** Boarded, broken, dull or whole, by as many draws as it takes. */
function pickState(
  draw: Draw,
  boarded: number,
  broken: number,
  dull: number,
): State {
  if (draw() < boarded) return "boarded";
  if (draw() < broken) return "broken";
  return dull === 1 || draw() < dull ? "dull" : "whole";
}
