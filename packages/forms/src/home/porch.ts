// The way in: a gabled porch, a roof along the wall, an arcade or a hood on
// brackets, with its floor, its steps, its pots and its climbers.

import {
  type Vec3,
  clamp,
  drawsFrom,
  fbm,
  lerp,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { cylinderOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import { normalized } from "../paint/turns.ts";
import { gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import { mound } from "./beds.ts";
import { garland } from "./climbing.ts";
import type { Porch } from "./draft.ts";
import type { Joiner } from "./joiner.ts";
import { masonry } from "./masonry.ts";
import { layRoof } from "./roof.ts";
import type { Roofing } from "./roofing.ts";
import { allFacing, loose } from "./sheets.ts";
import { roofOver } from "./slopes.ts";
import type { Roofed, Site } from "./site.ts";
import { frameAt, placeIn, steps } from "./space.ts";
import { type Stairs, deckOf } from "./stairs.ts";
import { oak } from "./timber.ts";
import { facing } from "./turns.ts";
import type { Tradition } from "./traditions.ts";
import { SIDES, Span } from "./volumes.ts";

/** A roof that leans on the wall. */
interface LeanTo extends Roofed {
  readonly x: readonly [from: number, to: number];
  /** Where its eave is, and how high it is a share `k` of the way out. */
  readonly front: number;
  readonly heightAt: (k: number) => number;
}

/** The roof of a porch. It is placed before the windows are, so that none is cut by it. A ruin has lost it. */
export class PorchRoof {
  readonly gable: Span | undefined;
  readonly lean: LeanTo | undefined;

  constructor({ plan, t, care }: Site) {
    const { porch } = plan;
    if (porch === undefined || care.broken > 0.8) return;
    if (porch.gable > 0) this.gable = gableOver(porch, t);
    else if (porch.lean !== 0) this.lean = leanOver(porch);
  }

  get roof(): Roofed | undefined {
    return this.gable ?? this.lean;
  }

  /** Whether one of these points lies under it, or less than 0.2 above it. */
  cuts(points: readonly Vec3[]): boolean {
    const { roof } = this;
    return (
      roof !== undefined &&
      points.some((p) => {
        const [x, , z] = placeIn(roof.back, ...p);
        return roof.roofY(x, z) > p[1] - 0.2;
      })
    );
  }
}

function gableOver(porch: Porch, t: Tradition): Span {
  const { x0, x1, back, front, y, gable, isHood, isSmall } = porch;
  // It runs back into the roof of the house.
  const into = isHood ? 0 : 1.6;
  const half = (x1 - x0) / 2;
  const isHipped = t.cover === "thatch" || t.hip === 1;
  return new Span({
    id: "porch",
    x: (x0 + x1) / 2,
    z: (front + 0.1 + back - into) / 2,
    turn: 0,
    wide: { [-1]: half, 1: half },
    l: front + 0.1 - back + into,
    h: y + 0.12,
    rise: gable,
    flare: t.flare,
    ov: isHood ? 0.15 : 0.32,
    oz: 0.28,
    hip: { [-1]: 0, 1: isHipped ? 1 : 0 },
    soft: t.soft * 1.2,
    thick: t.thick * (isSmall ? 0.7 : 0.6),
  });
}

function leanOver({ x0, x1, back, front: edge, y, lean }: Porch): LeanTo {
  const x = [x0 - 0.18, x1 + 0.18] as const;
  const front = edge + 0.38;
  const heightAt = (k: number): number =>
    lerp(y + lean, y - 0.02, 1 - (1 - k) ** 1.15);
  return {
    x,
    front,
    heightAt,
    back: new Matrix4(),
    roofY: (px, pz): number => {
      const isOver = px >= x[0] && px <= x[1] && pz >= back && pz <= front;
      return isOver ? heightAt((pz - back) / (front - back)) : -1;
    },
  };
}

/** A pot of clay with something in it. */
export function pot(
  site: Site,
  [x, y, z]: Vec3,
  s: number,
  seed: number,
): void {
  const { uses, like } = site;
  const draw = drawsFrom(seed);
  const joiner = site.joiner();
  const body = cylinderOf(0.17 * s, 0.12 * s, 0.3 * s, 14);
  joiner.add(body.shifted(x, y + 0.15 * s, z), R.clay, 0.02 + 0.06 * draw());
  const rim = cylinderOf(0.19 * s, 0.19 * s, 0.05, 14);
  joiner.add(rim.shifted(x, y + 0.3 * s, z), R.clay, 0.08);
  const top = y + 0.28 * s;
  const row = oneOf([R.leaf, R.blue, R.moss], draw);
  const h = (0.24 + 0.14 * draw()) * s;
  mound(uses, draw, {
    x,
    y: top,
    z,
    w: 0.27 * s,
    h: h * 1.05,
    n: Math.round(420 * s),
    size: 0.036,
    row,
    tone: -0.06,
  });
  if (draw() >= 0.8) return;
  const flower = oneOf([like.flower, R.coral, R.daisy, like.flower], draw);
  for (let i = 0; i < 5; i++) {
    const up = lerp(0.1, 0.95, (i + draw()) / 5);
    const a = i * 2.4 + draw() * 2;
    const o = Math.sqrt(1 - up * up);
    const d: Vec3 = [Math.cos(a) * o, up, Math.sin(a) * o];
    uses.add("sown in a pot", draw, {
      p: [
        x + d[0] * 0.26 * s,
        top + 0.09 * s + d[1] * 0.27 * s,
        z + d[2] * 0.26 * s,
      ],
      turn: facing(d, draw() * 6.28),
      size: Math.max(0.6, s),
      mark: 0.95,
      full: 0.8,
      row: flower,
      tone: -0.06 + d[1] * 0.1,
    });
  }
}

/** Half the width of the way through, and of a pier. */
const GATE = 0.78;
const PIER = 0.34;

class Building {
  readonly #site: Site;
  readonly #roofing: Roofing;
  readonly #porch: Porch;
  readonly #roof: PorchRoof;
  readonly #joiner: Joiner;
  readonly #deck: number;
  /** Its middle, and how wide it is. */
  readonly #middle: number;
  readonly #span: number;
  readonly #green: number;
  /** Into how many bays its posts part it. */
  readonly #bays: number;
  readonly #draw: Draw;

  constructor(roofing: Roofing, porch: Porch, roof: PorchRoof) {
    const { site } = roofing;
    const { green } = site.like;
    this.#site = site;
    this.#roofing = roofing;
    this.#porch = porch;
    this.#roof = roof;
    this.#joiner = site.joiner();
    this.#deck = deckOf(site);
    this.#middle = (porch.x0 + porch.x1) / 2;
    this.#span = porch.x1 - porch.x0;
    this.#green = green * (green > 0.8 ? 0.85 : 0.8);
    this.#bays = porch.isSmall ? 1 : Math.max(1, Math.round(this.#span / 2));
    this.#draw = drawsFrom(site.seed + 161);
  }

  /** Only a hood on two brackets. */
  hood(): void {
    const { gable } = this.#roof;
    if (gable === undefined) return;
    const { x0, x1, y, back, front } = this.#porch;
    roofOver(this.#roofing, gable, {
      seed: this.#site.seed + 340,
      give: 0.2,
      green: this.#green * 0.6,
      isSmall: true,
    });
    const joiner = this.#joiner;
    for (const x of [x0 + 0.12, x1 - 0.12]) {
      const at: Vec3 = [x, y - 0.02, (back + front) / 2];
      joiner.box(at, [0.11, 0.13, front - back], R.timber);
      const from: Vec3 = [x, y - 0.62, back + 0.05];
      joiner.bar(from, [x, y - 0.05, front - 0.12], 0.1, R.timber, 0.02);
    }
  }

  floor(): void {
    const { back, front, isArcade } = this.#porch;
    const { t, care } = this.#site;
    const z = (front + back) / 2;
    const deep = front - back;
    this.#joiner.box(
      [this.#middle, this.#deck - 0.09, z],
      [this.#span, 0.18, deep],
      isArcade || t.coat === "stone" ? R.stone : R.timber,
      0.02 - 0.1 * care.worn,
    );
    const base: Vec3 = [this.#span - 0.1, 1.4, deep - 0.1];
    this.#joiner.box([this.#middle, -0.62, z], base, R.stone, -0.12);
  }

  /** Where post `i` stands. */
  #postAt(i: number): number {
    const { x0, x1 } = this.#porch;
    return lerp(x0 + 0.07, x1 - 0.07, i / this.#bays);
  }

  /** The few posts that are left in a ruin. */
  stumps(): void {
    const { front, isArcade } = this.#porch;
    const draw = drawsFrom(this.#site.seed + 151);
    for (let i = 0; i <= this.#bays; i++) {
      if (draw() >= 0.35) continue;
      const h = 0.6 + 0.8 * draw();
      const x = this.#postAt(i);
      if (isArcade) {
        this.#joiner.box([x, h / 2, front], [PIER, h, PIER], R.stone, -0.06);
        continue;
      }
      const end: Vec3 = [x + wobble(draw, 0.15), h, front];
      const how = { isSplit: true, taper: 0.95 };
      oak(this.#site, this.#joiner, [x, 0, front], end, 0.15, how);
    }
  }

  roof(): void {
    const { gable, lean } = this.#roof;
    const { x0, x1, y, front } = this.#porch;
    const { seed } = this.#site;
    const green = this.#green;
    if (gable !== undefined) {
      const how = { seed: seed + 340, give: 0.35, green, isSmall: true };
      roofOver(this.#roofing, gable, how);
      if (gable.hip[1] < 1) this.#gableWall(gable);
      return;
    }
    if (lean !== undefined) this.#leanTo(lean);
    if (green <= 0.1) return;
    const [from, to] = [x0 - 0.1, x1 + (lean ? 0.2 : 0.3)];
    const z = lean ? lean.front : front + 0.36;
    const line = steps(lean ? 20 : 23, (a): Vec3 => [
      lerp(from, to, a),
      y + 0.02,
      z,
    ]);
    garland(
      this.#site,
      line,
      seed + (lean ? 350 : 360),
      lean
        ? { per: 220, drop: 0.32, bare: 0.62 - 0.45 * green, size: 0.052 }
        : { per: 300, drop: 0.36, bare: 0.6 - 0.45 * green, size: 0.052 },
    );
  }

  #leanTo({ x, front, heightAt }: LeanTo): void {
    const { back, lean } = this.#porch;
    const { t, seed } = this.#site;
    layRoof(this.#roofing, {
      at: (a, k) => [lerp(x[0], x[1], a), heightAt(k), lerp(back, front, k)],
      uv: ([px, , pz]) => [
        clamp((px - x[0]) / (x[1] - x[0])),
        clamp((pz - back) / (front - back)),
      ],
      seed: seed + 340,
      long: this.#span,
      deep: Math.hypot(front - back, lean),
      up: [0, 1, 0.6],
      give: 0.25,
      green: this.#green,
      thick: t.thick * 0.6,
      isSmall: true,
      nu: 30,
      nv: 8,
    });
  }

  /** A little wall in the gable of the porch. */
  #gableWall(gable: Span): void {
    const { t, like } = this.#site;
    const { y } = this.#porch;
    const w = gable.w / 2;
    const low = y - 0.12;
    const joiner = this.#site.joiner(
      frameAt(this.#middle, 0, gable.z + gable.l / 2 - 0.12, 0),
    );
    const topAt = (x: number): number =>
      Math.max(low, gable.roofY(x, gable.l / 2) - 0.12);
    const n = 14;
    const corners = Array.from({ length: n }, (_, i): Vec3[] => {
      const a = lerp(-w, w, i / n);
      const b = lerp(-w, w, (i + 1) / n);
      const [left, right]: [Vec3, Vec3] = [
        [a, low, 0],
        [b, topAt(b), 0],
      ];
      return [left, [b, low, 0], right, left, right, [a, topAt(a), 0]];
    }).flat();
    joiner.add(loose(corners), t.coat === "stone" ? R.stone : like.wall);
    if (!t.framed && t.coat !== "logs") return;
    const peak: Vec3 = [0, gable.roofY(0, gable.l / 2) - 0.2, 0.04];
    joiner.bar([0, y, 0.04], peak, 0.12, R.timber, 0.04, 0.06);
  }

  /** Posts and railings lean where nobody sets them right. */
  #tilt(): number {
    const { worn } = this.#site.care;
    return worn > 0.4 ? (this.#draw() - 0.5) * 0.1 * worn : 0;
  }

  /** What carries the roof: a beam, and posts or arches that leave room before the door. */
  frame(): void {
    const { x0, x1, y, back, front, isArcade } = this.#porch;
    const { post: row } = this.#site.t;
    const beam: Vec3 = [this.#span + 0.24, 0.17, 0.15];
    this.#joiner.box([this.#middle, y - 0.12, front], beam, row, 0.04);
    for (const x of [x0 + 0.06, x1 - 0.06]) {
      const at: Vec3 = [x, y - 0.12, (front + back) / 2];
      this.#joiner.box(at, [0.13, 0.15, front - back], row);
    }
    const { x: gate } = this.#site.plan.door;
    const posts = Array.from({ length: this.#bays + 1 }, (_, i) => {
      const x = this.#postAt(i);
      if (this.#bays === 1 || Math.abs(x - gate) >= 0.75) return x;
      const isLeft = x < gate || (x === gate && i % 2 > 0);
      return gate + (isLeft ? -0.85 : 0.85);
    }).toSorted((a, b) => a - b);
    if (isArcade) this.#arcade(posts);
    else for (const x of posts) this.#post(x);
  }

  /** Piers and round arches, washed like the house. */
  #arcade(posts: readonly number[]): void {
    const { y, front } = this.#porch;
    const { wall } = this.#site.like;
    const deck = this.#deck;
    const joiner = this.#joiner;
    for (const x of posts) {
      const pier: Vec3 = [PIER, y - deck, PIER];
      joiner.box([x, (y + deck) / 2, front], pier, wall, -0.01);
      const head: Vec3 = [PIER + 0.1, 0.09, PIER + 0.1];
      joiner.box([x, y - 0.82, front], head, R.stone, 0.04);
      const foot: Vec3 = [PIER + 0.08, 0.24, PIER + 0.08];
      joiner.box([x, deck + 0.12, front], foot, R.stone);
    }
    for (const [i, x] of posts.entries()) {
      const next = posts[i + 1];
      if (next !== undefined) this.#arch(x, next);
    }
  }

  /** One smooth sheet over the arch, front and back, with a soffit between. */
  #arch(left: number, right: number): void {
    const { y, front } = this.#porch;
    const { wall } = this.#site.like;
    const half = (right - left - PIER) / 2;
    if (half < 0.15) return;
    const rise = Math.min(0.68, half);
    const under = (a: number): number =>
      y - 0.78 + rise * Math.sqrt(Math.max(0, 1 - (a * 2 - 1) ** 2));
    const across = (a: number): number =>
      lerp(left + PIER / 2 - 0.02, right - PIER / 2 + 0.02, a);
    const d = PIER * 0.45;
    const lay = (at: (a: number, b: number) => Vec3, n: Vec3): void =>
      this.#joiner.add(allFacing(gridOf(at, 24, 1), n), wall, -0.03);
    for (const s of [1, -1]) {
      lay(
        (a, b) => [across(a), lerp(under(a), y, b), front + s * d],
        [0, 0, s],
      );
    }
    lay((a, b) => [across(a), under(a), front - d + 2 * d * b], [0, -1, 0]);
  }

  #post(x: number): void {
    const { x0, x1, y, front } = this.#porch;
    const { t, care } = this.#site;
    const { post: row } = t;
    const deck = this.#deck;
    const joiner = this.#joiner;
    const lean = this.#tilt();
    const w = t.coat === "logs" ? 0.19 : 0.14;
    const { worn } = care;
    const size: Vec3 = [w, y - deck, w];
    joiner.box([x, (y + deck) / 2, front], size, row, 0.06 - 0.12 * worn, lean);
    const head: Vec3 = [w + 0.07, 0.09, w + 0.06];
    joiner.box([x, y - 0.26, front], head, row, 0.08 - 0.1 * worn);
    for (const s of SIDES) {
      const end = x + s * 0.5;
      if (end <= x0 || end >= x1) continue;
      // Curved braces, a few short pieces each.
      const at = (j: number): Vec3 => {
        const k = (j / 4) * 1.5708;
        const out = s * 0.5 * (1 - Math.cos(k));
        return [x + out, y - 0.85 + 0.62 * Math.sin(k), front];
      };
      for (let j = 1; j <= 4; j++) {
        const from: Vec3 = j === 1 ? [x, y - 0.85, front] : at(j - 1);
        joiner.bar(from, at(j), 0.085, row, 0.04 - 0.1 * worn);
      }
    }
  }

  /** What closes the bays beside the way through: a railing with pots on the floor behind it, or a low wall with pots on top. */
  railings(): void {
    const { x0, x1, hasRail, isArcade, isSmall } = this.#porch;
    if (isSmall) return;
    const { x: gate } = this.#site.plan.door;
    const bays = [
      [x0 + 0.14, gate - GATE],
      [gate + GATE, x1 - 0.14],
    ] as const;
    for (const [a, b] of bays) {
      if (b - a <= 0.3) continue;
      if (hasRail) this.#railing(a, b);
      else if (isArcade) this.#parapet(a, b);
      else this.#ledge(a, b);
      if (this.#site.care.tended > 0.3) this.#pots(a, b);
    }
  }

  #railing(a: number, b: number): void {
    const { front } = this.#porch;
    const { t, care } = this.#site;
    const { worn } = care;
    const [c, long] = [(a + b) / 2, b - a];
    const deck = this.#deck;
    const joiner = this.#joiner;
    const tone = -0.12 * worn;
    const lean = this.#tilt();
    const rail: Vec3 = [long, 0.06, 0.09];
    joiner.box([c, deck + 0.84, front], rail, t.sash, tone, lean);
    const foot: Vec3 = [long, 0.05, 0.06];
    joiner.box([c, deck + 0.14, front], foot, t.sash, -0.03 - 0.12 * worn);
    const many = Math.round(long / 0.2);
    for (let k = 0; k <= many; k++) {
      if (worn >= 0.4 && this.#draw() <= 0.35 * worn) continue;
      const x = lerp(a + 0.05, b - 0.05, k / many);
      const bar: Vec3 = [0.034, 0.68, 0.034];
      joiner.box([x, deck + 0.48, front], bar, t.sash, -0.02 - 0.12 * worn);
    }
  }

  /** A low wall with a ledge for pots. */
  #ledge(a: number, b: number): void {
    const { front } = this.#porch;
    const [c, long] = [(a + b) / 2, b - a];
    const deck = this.#deck;
    const wall: Vec3 = [long, 0.62, 0.16];
    this.#joiner.box([c, deck + 0.3, front], wall, R.stone, -0.1);
    const ledge: Vec3 = [long + 0.06, 0.07, 0.26];
    this.#joiner.box([c, deck + 0.64, front], ledge, R.stone, 0.04);
    const face = {
      frame: this.#joiner.frame,
      x: [a, b],
      y: [deck, deck + 0.61],
      z: front + 0.09,
      seed: this.#site.seed + 171,
    } as const;
    masonry(this.#site, face, { tone: -0.08 });
  }

  #parapet(a: number, b: number): void {
    const { front } = this.#porch;
    const [c, long] = [(a + b) / 2, b - a];
    const { wall } = this.#site.like;
    const deck = this.#deck;
    const size: Vec3 = [long, 0.56, 0.2];
    this.#joiner.box([c, deck + 0.28, front], size, wall, -0.02);
    const cap: Vec3 = [long + 0.04, 0.08, 0.3];
    this.#joiner.box([c, deck + 0.6, front], cap, R.stone, 0.04);
  }

  #pots(a: number, b: number): void {
    const { front, hasRail } = this.#porch;
    const site = this.#site;
    const draw = this.#draw;
    const y = this.#deck + (hasRail ? 0 : 0.68);
    const z = front - (hasRail ? 0.25 : 0);
    const many = Math.max(1, Math.round((b - a) / 0.55));
    for (let k = 0; k < many; k++) {
      if (draw() > 0.35 + 0.5 * site.care.tended) continue;
      const x = lerp(a, b, (k + 0.5) / many) + wobble(draw, 0.15);
      pot(site, [x, y, z], 0.55 + 0.25 * draw(), site.seed + k * 5 + 3);
    }
  }

  /** Something climbs the posts. */
  climbers(): void {
    const { x0, x1, hasRail, isSmall } = this.#porch;
    const { climber } = this.#site.like;
    if (climber === "swept" || isSmall) return;
    const hasTwo = this.#bays > 1 || !hasRail;
    for (const x of hasTwo ? [x0 + 0.05, x1 - 0.05] : [x0 + 0.05]) {
      for (let i = 0; i < LEAVES; i++) this.#tuft(x, i);
      const flowers = this.#flowers;
      for (let i = 0; i < flowers; i++) this.#blossom(x, i, flowers);
    }
  }

  get #flowers(): number {
    const { climber } = this.#site.like;
    if (climber === "roses") return 40;
    return climber === "ivy" && this.#site.care.tended > 0.4 ? 18 : 0;
  }

  /** A place about a post, and the way it faces. */
  #about(x: number, i: number, share: number): Climbed {
    const { y, front, isArcade } = this.#porch;
    const draw = this.#draw;
    const up = share * y;
    const a = i * 2.4 + draw();
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const n = normalized([cos * 0.6, 0.35, 0.3 + sin * 0.6]);
    const mass = 0.12 + 0.24 * fbm(up * 1.3 + x, this.#site.seed, 2);
    const d = mass * (0.5 + 0.4 * draw()) * (0.75 + 0.5 * smooth(0.8, y, up));
    const p: Vec3 = isArcade
      ? this.#onPier(x, up, i)
      : [x + cos * d, up, front + 0.04 + sin * d * 0.8];
    return { p, n, a, up };
  }

  /** A pier is broad and flat, so what climbs it lies on its outer corner, close enough to be one growth, and not in the air before it. */
  #onPier(x: number, y: number, i: number): Vec3 {
    const { x0, x1, front, y: high } = this.#porch;
    const half = 0.2;
    const side = x < (x0 + x1) / 2 ? -1 : 1;
    const ragged = noise(y * 1.4 + this.#site.seed, i * 0.7);
    const along = 0.3 * ragged * (1.1 - (0.5 * y) / high);
    return i % 2 > 0
      ? [x + side * (half - along), y, front + half]
      : [x + side * half, y, front + half - along];
  }

  #tuft(x: number, i: number): void {
    const draw = this.#draw;
    const { p, n, a, up } = this.#about(x, i, (i + draw()) / LEAVES);
    this.#site.uses.add("tuft", draw, {
      p,
      turn: facing(n, draw() * 6.28),
      mark: 1.05,
      ...this.#site.dyed({
        row: R.ivy,
        into: R.deep,
        share: 0.4,
        tone: -0.08 + (noise(up * 3 + x, a) - 0.5) * 0.24,
      }),
    });
  }

  #blossom(x: number, i: number, of: number): void {
    const draw = this.#draw;
    const { p, n } = this.#about(x, i + LEAVES, (i + draw()) / of);
    this.#site.uses.add("sown", draw, {
      p: [p[0] + n[0] * 0.05, p[1] + n[1] * 0.05, p[2] + n[2] * 0.05],
      turn: facing(n, draw() * 6.28),
      size: 1.5,
      mark: 1.03,
      full: 0.4,
      row: this.#site.like.flower,
      tone: 0,
    });
  }

  /** A lantern by the door. */
  lantern(): void {
    const { door } = this.#site.plan;
    const joiner = this.#joiner;
    const x = door.x + 0.85;
    const y = Math.min(1.95, this.#porch.y - 0.3);
    const z = door.z + 0.16;
    joiner.box([x, y + 0.24, door.z + 0.1], [0.03, 0.03, 0.2], R.dark, 0.05);
    joiner.box([x, y + 0.17, z], [0.17, 0.04, 0.17], R.dark, 0.05);
    joiner.box([x, y, z], [0.12, 0.24, 0.12], R.lamp, 0.05);
    joiner.box([x, y - 0.14, z], [0.16, 0.03, 0.16], R.dark, 0.05);
  }
}

/** Clumps of leaves on a post. */
const LEAVES = 58;

interface Climbed {
  readonly p: Vec3;
  readonly n: Vec3;
  /** Where it is round the post, and how high. */
  readonly a: number;
  readonly up: number;
}

/** Builds the way in, from its steps to its lantern. */
export function buildPorch(
  roofing: Roofing,
  roof: PorchRoof,
  stairs: Stairs,
): void {
  const { site } = roofing;
  const { porch, door } = site.plan;
  const wide = site.isHut ? 0.95 : 1.4;
  if (porch === undefined) {
    stairs.toDoor(door.z, wide);
    return;
  }
  const work = new Building(roofing, porch, roof);
  if (porch.isHood) {
    stairs.toDoor(door.z, wide);
    work.hood();
    return;
  }
  stairs.toDoor(porch.front, wide, porch);
  work.floor();
  if (site.care.broken > 0.8) {
    work.stumps();
    return;
  }
  work.roof();
  work.frame();
  work.railings();
  work.climbers();
  if (site.care.broken < 0.2) work.lantern();
}
