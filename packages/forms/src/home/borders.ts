// What grows at the foot of the walls: a border somebody planted, or what came by
// itself.

import { SIDES } from "./volumes.ts";
import { type Vec3, drawsFrom, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { hosta } from "../beds/index.ts";
import { type Ground, Plot, type Spot } from "../beds/plot.ts";
import { R } from "../paint/light.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import {
  bush,
  drift,
  hydrangea,
  lavender,
  mat,
  meadow,
  weeds,
} from "./beds.ts";
import type { Places } from "./places.ts";
import type { Site } from "./site.ts";
import { placeIn } from "./space.ts";
import type { Wall } from "./walls.ts";

/** The level ground that a bed is painted on, before it is let down to the land. */
export const LEVEL: Ground = {
  height: () => 0,
  normal: () => [0, 1, 0],
  tone: () => -0.1,
  onPath: () => 0,
};

const LEAVES = [R.leaf, R.blue, R.moss] as const;

class Border {
  readonly #site: Site;
  readonly #places: Places;
  readonly #plot: Plot;
  readonly #draw: Draw;
  /** Whether it is in its glory, stands to the sills and spills over the grass. */
  readonly #isFull: boolean;
  /** How large its plants are. */
  readonly #big: number;

  constructor(site: Site, places: Places, plot: Plot) {
    const { care, plan, isHut } = site;
    this.#site = site;
    this.#places = places;
    this.#plot = plot;
    this.#draw = drawsFrom(site.seed + 580);
    this.#isFull = care.tended > 0.8;
    const size = isHut ? 0.8 : 1 + 0.06 * plan.weight;
    this.#big = size * (this.#isFull && !isHut ? 1.32 : 1);
  }

  /** How likely something grows at a place that has room for it. */
  #chance(least: number, most: number): number {
    const { tended, wild } = this.#site.care;
    return least + most * Math.max(tended, wild);
  }

  atWall(wall: Wall): void {
    const { isHut } = this.#site;
    const isFront = wall.n[2] > 0.5;
    const rate = isFront ? 1.3 : 0.9;
    for (const x of this.#places.along(wall, 0.62, 0.62)) {
      const usual = this.#isFull ? 1 : this.#chance(0.25, 0.6);
      if (this.#draw() > (isHut ? 0.75 : rate) * usual) continue;
      this.#plant(wall, x);
    }
    for (const e of SIDES) this.#corner(wall, e);
  }

  #plant(wall: Wall, x: number): void {
    const { care, isHut, uses } = this.#site;
    const draw = this.#draw;
    const px = x + wobble(draw, 0.3);
    const p = placeIn(wall.frame, px, 0, 0.42 + 0.16 * draw());
    const k = draw();
    if (care.tended <= 0.3) {
      weeds(uses, draw, [p[0], 0, p[2]]);
      return;
    }
    const isUnderWindow = this.#site
      .holesIn(wall)
      .some((o) => o.y < 1.2 && Math.abs(o.x - x) < o.w / 2 + 0.2);
    this.#tended({ x: p[0], z: p[2] }, k, isUnderWindow);
    if (this.#isFull && !isHut && draw() < 0.8) this.#before(wall, x);
  }

  /** One of the plants of a tended border. Nothing tall stands under a window. */
  #tended(at: Spot, k: number, isUnderWindow: boolean): void {
    const { uses, like } = this.#site;
    const draw = this.#draw;
    const big = this.#big;
    const flowers = [like.flower, like.second, like.flower, R.violet, R.sky];
    const many = this.#isFull ? 5 : 3;
    const row = flowers[Math.trunc(draw() * many)] as number;
    if (!isUnderWindow && k < 0.2) this.#spires(at, row);
    else if (k < 0.34) {
      const own = oneOf([R.violet, R.violet, R.sky], draw);
      const size = { n: 34, w: 0.42 * big, h: 0.5 * big };
      lavender(uses, draw, { ...at, ...size, row: own });
    } else if (k < 0.48) {
      const own = oneOf([R.sky, R.rose, R.violet], draw);
      hydrangea(uses, draw, { ...at, w: big * 0.46, h: big * 0.62, row: own });
    } else if (k < 0.58) {
      hosta(this.#plot, draw, LEVEL, { ...at, n: 9, size: 0.75 });
    } else if (k < 0.72) {
      meadow(uses, draw, { ...at, n: 16, w: 0.45, h: 0.5, row: like.second });
    } else this.#shrub(at, row);
  }

  #spires(at: Spot, row: number): void {
    const draw = this.#draw;
    const [n, tall, spread] = this.#isFull ? [9, 1.35, 0.24] : [6, 1, 0.17];
    const h = (0.95 + 0.4 * draw()) * tall;
    drift(this.#site.uses, draw, { ...at, n, h, row, spread });
  }

  #shrub(at: Spot, row: number): void {
    const draw = this.#draw;
    const big = this.#big;
    bush(this.#site.uses, draw, {
      ...at,
      w: big * (0.42 + 0.16 * draw()),
      h: big * (0.5 + 0.28 * draw()),
      n: 420,
      bunches: this.#isFull ? 13 : 5,
      row,
      leaf: oneOf(LEAVES, draw),
    });
  }

  /** Something low before a tended bed, that carries the border along and lets it run out into the lawn. */
  #before(wall: Wall, x: number): void {
    const { uses, like } = this.#site;
    const draw = this.#draw;
    const px = x + wobble(draw, 0.4);
    const p = placeIn(wall.frame, px, 0, 0.95 + 0.25 * draw());
    const isOpen =
      this.#places.fromDoor(p, 1.6) > 1.7 &&
      !this.#site.hides(p, undefined, 0.5) &&
      !this.#places.isInPorch(p, 0.5);
    if (!isOpen) return;
    const at = { x: p[0], z: p[2] };
    if (draw() < 0.55) {
      mat(uses, draw, {
        ...at,
        w: 0.46 + 0.24 * draw(),
        n: 130,
        flowers: 70,
        row: oneOf([like.second, R.daisy, like.flower, R.sky], draw),
      });
      return;
    }
    bush(uses, draw, {
      ...at,
      w: 0.44 + 0.16 * draw(),
      h: 0.42 + 0.2 * draw(),
      n: 340,
      bunches: 13,
      row: oneOf([like.second, R.daisy, like.flower], draw),
      leaf: oneOf(LEAVES, draw),
    });
  }

  #isCornerOpen(p: Vec3): boolean {
    return (
      !this.#site.hides(p, undefined, 0.25) &&
      !this.#places.isInPorch(p, 0.5) &&
      this.#places.fromDoor(p, 0.9) >= 1.9
    );
  }

  /** A rounded bush stands at the corner and ties the house to the ground. */
  #corner(wall: Wall, e: number): void {
    const { care, like, isHut, uses } = this.#site;
    const draw = this.#draw;
    if (wall.id < 0 || isHut || draw() > 0.25 + 0.4 * care.tended) return;
    const p = placeIn(wall.frame, (e * wall.w) / 2 + e * 0.1, 0, 0.45);
    if (!this.#isCornerOpen(p)) return;
    if (care.tended <= 0.3) {
      weeds(uses, draw, [p[0], 0, p[2]], 1.6);
      return;
    }
    bush(uses, draw, {
      x: p[0],
      z: p[2],
      w: 0.55 + 0.25 * draw(),
      h: 0.65 + 0.4 * draw(),
      n: 620,
      bunches: this.#isFull ? 16 : 7,
      row: oneOf([like.flower, like.second, like.flower], draw),
      leaf: oneOf(LEAVES, draw),
    });
  }

  /** Before the porch, on either side of its steps. */
  atPorch(): void {
    const { porch, door } = this.#site.plan;
    if (porch === undefined || porch.isHood || porch.isSmall) return;
    const { care, uses } = this.#site;
    const draw = this.#draw;
    for (let x = porch.x0 + 0.25; x < porch.x1; x += 0.6) {
      if (Math.abs(x - door.x) < 1.15) continue;
      if (draw() > this.#chance(0.3, 0.6)) continue;
      const at = {
        x: x + wobble(draw, 0.2),
        z: porch.front + 0.42 + 0.12 * draw(),
      };
      const k = draw();
      if (care.tended < 0.3) weeds(uses, draw, [at.x, 0, at.z]);
      else this.#beforePorch(at, k);
    }
  }

  #beforePorch(at: Spot, k: number): void {
    const { like, uses } = this.#site;
    const draw = this.#draw;
    if (k < 0.35) {
      const row = oneOf([R.violet, R.sky], draw);
      lavender(uses, draw, { ...at, n: 30, w: 0.4, h: 0.45, row });
    } else if (k < 0.6) {
      const row = like.second;
      meadow(uses, draw, { ...at, n: 14, w: 0.42, h: 0.45, row });
    } else {
      bush(uses, draw, {
        ...at,
        w: 0.4 + 0.15 * draw(),
        h: 0.45 + 0.2 * draw(),
        n: 380,
        bunches: this.#isFull ? 12 : 5,
        row: like.flower,
        leaf: oneOf(LEAVES, draw),
      });
    }
  }
}

/** Plants the borders. Their broad leaves are a paint of their own. */
export function plantBorders(site: Site, places: Places, parts: Parts): Paint {
  const plot = new Plot(new Paint(parts));
  site.ground.follow(() => {
    const border = new Border(site, places, plot);
    for (const wall of site.faces) border.atWall(wall);
    border.atPorch();
  });
  const paint = plot.done();
  site.ground.settle(paint);
  return paint;
}
