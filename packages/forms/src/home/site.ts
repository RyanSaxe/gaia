// The building site that every painter of a home shares: its volumes and walls, the
// paint, and the openings cut so far.

import type { Draw } from "../beds/chance.ts";
import type { Vec3 } from "@gaia/numbers";
import type { Block } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts, type Place } from "../paint/paint.ts";
import { Matrix4 } from "../three.ts";
import type { Care } from "./care.ts";
import type { Ruin } from "./decay.ts";
import { Ground, type Land } from "./ground.ts";
import { Joiner } from "./joiner.ts";
import type { HomePlan } from "./plan.ts";
import type { Shell } from "./shell.ts";
import type { Taste } from "./taste.ts";
import type { Tradition } from "./traditions.ts";
import { Uses } from "./uses.ts";
import type { Volume } from "./volumes.ts";
import type { Standings, Wall } from "./walls.ts";

/** The part of a wall that is cut out, in the wall's frame. */
export interface Cut {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly isArched: boolean;
}

/** The room that a door or a window takes on a wall, trimmings included. */
export interface Hole {
  readonly wall: Wall;
  /** Its middle and its foot, and how wide and high it is. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly isDoor: boolean;
  /** How wide the sill of a window is. */
  readonly sill?: number;
  readonly hasOpenSash: boolean;
  /** Where one sees and walks through the wall. */
  readonly cut?: Cut;
}

/** Anything with a roof that a window may not run into. */
export interface Roofed {
  readonly back: Matrix4;
  roofY(x: number, z: number): number;
}

/** What a home is built from. */
export interface Asked {
  readonly plan: HomePlan;
  readonly t: Tradition;
  readonly care: Care;
  readonly like: Taste;
  readonly seed: number;
  readonly land: Land | undefined;
}

export class Site implements Omit<Asked, "land"> {
  readonly plan: HomePlan;
  readonly t: Tradition;
  readonly care: Care;
  readonly like: Taste;
  readonly seed: number;
  readonly paint: Paint;
  readonly uses = new Uses();
  readonly shell: Shell;
  readonly walls: readonly Wall[];
  /** Places to stand things against: the walls, and four sides of each drum that stands on the ground. */
  readonly faces: readonly Wall[];
  readonly ground: Ground;
  readonly holes: Hole[] = [];
  /** Steps and floors that carry a walker. */
  readonly carries: Block[] = [];

  constructor(
    { plan, t, care, like, seed, land }: Asked,
    { shell, walls, faces }: Standings,
    parts: Parts,
  ) {
    this.plan = plan;
    this.t = t;
    this.care = care;
    this.like = like;
    this.seed = seed;
    this.shell = shell;
    this.walls = walls;
    this.faces = faces;
    this.paint = new Paint(parts);
    this.ground = new Ground(land, this.paint, this.uses);
  }

  /** Whether it is the smallest kind of home. */
  get isHut(): boolean {
    return this.plan.weight === 0;
  }

  ruinOf(v: Volume): Ruin {
    return this.shell.ruinOf(v);
  }

  /** Whether the walls of a volume have come down in places. */
  isBroken(v: Volume): boolean {
    return this.ruinOf(v).broke > 0;
  }

  hides(p: Vec3, self?: Volume, margin?: number): boolean {
    return this.shell.hides(p, self, margin);
  }

  joiner(frame = new Matrix4()): Joiner {
    return new Joiner(this.paint.built, frame);
  }

  /** How far neglect darkens painted timber. */
  get dull(): number {
    return this.care.worn > 0.4 ? -0.12 * this.care.worn : 0;
  }

  /** The openings of one wall. */
  holesIn(wall: Wall): Hole[] {
    return this.holes.filter((hole) => hole.wall === wall);
  }

  /**
   * What climbs decides its colors: ivy as it comes, a creeper turned to autumn, or
   * a green one. There is one russet for the whole house, so a turned creeper is
   * lit as one mass and never speckled.
   */
  dyed(look: Dye): Dye {
    const { climber, isTurned } = this.like;
    if (climber !== "vine") return look;
    if (isTurned) return { row: R.rust, tone: look.tone * 0.8 - 0.08 };
    return { ...look, row: look.row === R.ivy ? R.leaf : look.row };
  }

  /** Lays one soft wash of color on a surface. */
  stain(
    draw: Draw,
    p: Vec3,
    n: Vec3,
    dir: Vec3,
    [w, h]: readonly [number, number],
    row: number,
    tone: number,
    lift = 0.014,
  ): void {
    this.paint.bags.stains.add({
      p,
      n,
      dir,
      w,
      h,
      mark: MARK.puff,
      row,
      tone,
      face: 0,
      lift,
      seed: draw(),
    });
  }
}

/** The ramps and the value of something that climbs. */
export type Dye = Pick<Place, "into" | "share"> & {
  readonly row: number;
  readonly tone: number;
};
