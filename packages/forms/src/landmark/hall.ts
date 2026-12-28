// The domed hall, where everything around it comes to meet: a ring of windows under a
// great dome, with columns, chapels and a garden round it.

import {
  TAU,
  type Vec3,
  along,
  clamp,
  lerp,
  noise,
  oneOf,
} from "@gaia/numbers";
import { type Draw, gapOf, wobble } from "../beds/chance.ts";
import { cylinderOf } from "../bodies.ts";
import { frameAt, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import type { Matrix4 } from "../three.ts";
import { type Bedded, footBeds, garden } from "./beds.ts";
import { corbels, ring, teeth } from "./courses.ts";
import { garland } from "./garland.ts";
import { floor, rubble, steps, terrace } from "./ground.ts";
import { roofOver, roundRoof } from "./roofs.ts";
import { fit, turret } from "./round.ts";
import {
  type Opening,
  type Sheet,
  type Top,
  brokenTop,
  drumOf,
  sheetOf,
  turnOf,
  turned,
} from "./sheet.ts";
import { type Roof, type Site, at5, range, seedOf } from "./site.ts";
import { column } from "./things.ts";
import { plant } from "./trees.ts";
import { cupola, roundWall } from "./walls.ts";

/** How high the ring of windows over the lower walls is, by its weight. */
const UPPER = [0, 0, 1.9, 2.5, 3.3] as const;

/** The dome of a hall: its shape, how high it is, and what covers it. */
interface Dome {
  readonly shape: "dome" | "onion";
  readonly tall: number;
  readonly kind: Roof;
}

class Hall {
  readonly #site: Site;
  readonly #radius: number;
  readonly #seed: number;
  readonly #side: Side;
  readonly #raised: number;
  /** Whether round chapels crowd against it. If not, a walk of columns runs all the way round a hall that weighs enough, `porch` meters wide. */
  readonly #hasChapels: boolean;
  readonly #porch: number;
  readonly #terrace: number;
  /** How high its lower walls go, and all of them with the ring of windows above. */
  readonly #walls: number;
  readonly #high: number;
  readonly #base: Matrix4;
  readonly #dome: Dome;
  readonly #inner: Draw;

  constructor(site: Site) {
    const { rank, isSlender } = site;
    const draw = site.draws("shape");
    this.#site = site;
    this.#radius =
      at5([1.9, 2.7, 4, 5.6, 7.6], rank) *
      (isSlender ? 0.9 : 1.08) *
      range(draw, 0.96, 1.05);
    this.#seed = seedOf(draw);
    this.#side = draw() < 0.5 ? -1 : 1;
    this.#raised = at5([0.3, 0.45, 0.8, 1.1, 1.5], rank);
    this.#hasChapels = rank >= 2 && draw() < 0.42;
    this.#porch = rank >= 2 && !this.#hasChapels ? 1.7 + rank * 0.25 : 0;
    this.#terrace =
      this.#radius +
      (this.#hasChapels ? this.#radius * 0.42 : this.#porch) +
      at5([0.9, 1.2, 2.4, 3.2, 4.2], rank);
    this.#walls =
      at5([2.6, 3.4, 4.2, 5.4, 6.6], rank) * (isSlender ? 1.14 : 0.94);
    this.#high = this.#walls + at5(UPPER, rank);
    this.#base = frameAt(0, this.#raised, 0, 0);
    this.#dome = this.#domeOf(draw);
    this.#inner = site.draws("dress");
  }

  /** A dome in the color of its wall reads as a plaster model, so slate never lies on gray stone. Some take the other roof than was asked for: slate over warm stone, tile over cool. */
  #domeOf(draw: Draw): Dome {
    const { hue, roof, isCool } = this.#site;
    const shape = oneOf(["dome", "dome", "onion"] as const, draw);
    const hasOtherRoof = draw() < 0.45 && shape === "dome";
    const usual = roof === "slate" && isCool ? "tile" : roof;
    const other = isCool || hue.main === R.white ? "tile" : "slate";
    const wide = this.#radius * range(draw, 0.78, 1.1);
    const tall = wide * (shape === "onion" ? 1.25 : 1);
    return { shape, tall, kind: hasOtherRoof ? other : usual };
  }

  /** A frame on its floor, by an angle and how far out it is. */
  #out(a: number, d: number): Matrix4 {
    const at = frameAt(Math.sin(a) * d, 0, Math.cos(a) * d, a);
    return within(this.#base, at);
  }

  build(): number {
    const site = this.#site;
    const { rank } = site;
    const seed = this.#seed;
    const radius = this.#radius;
    const raised = this.#raised;
    const stairReach = terrace(site, {
      radius: this.#terrace,
      high: raised,
      seed: seed + 1,
      gate: 2.2 + 0.5 * rank,
      n: 12 + rank * 7,
    });
    const door = this.#door;
    const [body, top] = this.#body(door);
    if (this.#porch > 0) this.#walk();
    const frame = within(this.#base, frameAt(0, this.#high, 0, 0));
    if (top === undefined) this.#cover(body, frame);
    else this.#ruin(frame, top);
    this.#arms();
    const step = body.frameAt(0, 0, -0.1);
    steps(site, step, { wide: door.w + 1.1, rise: 0.34, seed, land: 0.55 });
    const out = this.#porch > 0 ? radius + this.#porch + 0.5 : radius * 1.05;
    footBeds(site, site.draws("beds"), out, {
      n: 9 + rank * 3,
      y: raised - 0.05,
      clear: 0.42,
    });
    if (site.isDerelict) this.#strew();
    return Math.max(this.#terrace + 2.4, stairReach + 1.1);
  }

  get #door(): Opening {
    const { rank } = this.#site;
    return {
      t: 0,
      v: 0.1,
      w: 1.25 + rank * 0.26,
      h: 2.1 + rank * 0.36,
      isArched: true,
      kind: "door",
    };
  }

  #openings(door: Opening): Opening[] {
    const { rank } = this.#site;
    const girth = TAU * this.#radius;
    const walls = this.#walls;
    const upper = at5(UPPER, rank);
    const n = Math.max(5, Math.round(girth / (1.7 + rank * 0.16)));
    const h = Math.min(walls - 1.6, 1.3 + rank * 0.34);
    const usual = { isArched: true, kind: "window" } as const;
    const out = [door];
    for (let i = 1; i < n; i++) {
      const fromDoor = (Math.min(i, n - i) / n) * girth;
      if (fromDoor <= door.w / 2 + 0.75) continue;
      out.push({ ...usual, t: i / n, v: 0.85, w: 0.66 + rank * 0.08, h });
    }
    for (let i = 0; i < (upper > 0 ? n : 0); i++) {
      out.push({
        ...usual,
        t: (i + 0.5) / n,
        v: walls + upper * 0.36,
        w: 0.56 + rank * 0.05,
        h: upper * 0.46,
      });
    }
    return out;
  }

  /** Its walls, and in a ruin how high they still stand. */
  #body(door: Opening): readonly [Sheet, Top | undefined] {
    const site = this.#site;
    const { rank, isRuined, decay } = site;
    const seed = this.#seed;
    const radius = this.#radius;
    const high = this.#high;
    const profile = [
      [radius * 1.05, -0.4],
      [radius, 0.6],
      [radius, high],
    ] as const;
    const openings = this.#openings(door);
    const whole = drumOf(this.#base, profile, { seed });
    const top = isRuined
      ? brokenTop(whole, seed, high * 0.7, high * 1.05, {
          breach: 0.5 + this.#side * 0.3,
          wide: 0.16,
        })
      : undefined;
    const wall = roundWall(site, this.#base, profile, seed, {
      openings,
      top,
      holes: site.isFailing ? 0.74 : undefined,
      thick: 0.45 + rank * 0.06,
      ledges: [high, this.#walls],
      ivy: at5([0.4, 0.42, 0.32, 0.2, 0.28], site.care),
      per: 330 - rank * 40,
      leaf: 0.08 + rank * 0.007,
      course: 0.34 + rank * 0.02,
      long: 0.66 + rank * 0.05,
    });
    const { sheet, field, standing } = wall;
    const how = { standing, lit: 0.5, box: 0.25, shutter: 0 };
    fit(site, sheet, openings, this.#inner, how);
    if (isRuined && field !== undefined) {
      site.ring(sheet, field, high * 0.6 + this.#raised, 0.5);
    } else site.post(0, 0, radius * 1.05, high + this.#raised);
    ring(site, sheet, 0.24, {
      h: 0.4,
      out: 0.1,
      deep: 0.34,
      seed,
      from: 0.06,
      till: 0.94,
      gone: decay * 0.12,
    });
    return [sheet, top];
  }

  /** A walk of columns under a low roof of its own. */
  #walk(): void {
    const site = this.#site;
    const { rank, isRuined } = site;
    const seed = this.#seed;
    const radius = this.#radius;
    const wide = radius + this.#porch;
    const high = this.#walls * 0.62;
    const n = 8 + rank * 3;
    const draw = site.draws("columns");
    const whole: boolean[] = [];
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * TAU;
      const isGone = isRuined && draw() < 0.45;
      whole.push(!isGone);
      column(site, this.#out(a, wide), {
        h: high,
        radius: 0.17 + rank * 0.035,
        seed: seed + i,
        left: isGone ? range(draw, 0.2, 0.75) : 1,
      });
      const [x, z] = [Math.sin(a) * wide, Math.cos(a) * wide];
      site.post(x, z, 0.3 + rank * 0.03, high + this.#raised);
      if (isGone) this.#fallenDrum(a, wide, draw);
    }
    floor(site, within(this.#base, frameAt(0, 0.03, 0, 0)), wide + 0.5, {
      row: R.earth,
      tone: -0.1,
      seed,
      inner: radius * 0.96,
    });
    const beam = [
      [wide + 0.02, high + 0.4],
      [wide + 0.02, high + 0.95],
    ] as const;
    const edge = drumOf(this.#base, beam, { seed, uneven: 0.004 });
    const isWhole = (i: number): boolean => whole[((i % n) + n) % n] === true;
    // The beam lies on only where the columns on both sides of it still stand.
    const kept = (t: number): number => {
      const i = t * n - 0.5;
      const isHeld =
        isWhole(Math.floor(i + 0.02)) && isWhole(Math.ceil(i - 0.02));
      return isHeld ? 1 : -1;
    };
    for (const [v, h, out] of [
      [high + 0.58, 0.32, 0.2],
      [high + 0.8, 0.16, 0.32],
    ] as const) {
      ring(site, edge, v, {
        h,
        deep: 0.5,
        out,
        long: (TAU * wide) / n,
        seed: seed + v,
        field: isRuined ? kept : undefined,
        tone: -0.03,
      });
    }
    if (!isRuined) this.#walkRoof(wide, high);
  }

  /** The drum that fell from a column. */
  #fallenDrum(a: number, wide: number, draw: Draw): void {
    const site = this.#site;
    const { rank } = site;
    const d = wide + range(draw, 0.2, 1.1);
    const at = frameAt(
      Math.sin(a + 0.12) * d,
      0.2,
      Math.cos(a + 0.12) * d,
      draw() * 3,
    );
    const drum = cylinderOf(0.17 + rank * 0.03, 0.18 + rank * 0.035, 0.9, 16);
    const lies = drum.turnedZ(Math.PI / 2 - 0.1);
    site.joiner(within(this.#base, at)).add(lies, site.hue.trim, -0.08);
  }

  #walkRoof(wide: number, high: number): void {
    const radius = this.#radius;
    const low = high + 0.86;
    const top = Math.min(this.#walls - 0.1, low + this.#porch * 0.62);
    const out = wide + 0.42;
    const long = Math.hypot(out - radius, top - low);
    const sheet = sheetOf(this.#base, {
      at: (t, v) => {
        const k = v / long;
        const a = t * TAU;
        const d = lerp(out, radius - 0.05, k);
        const sag = 0.1 * Math.sin(k * Math.PI);
        return [Math.sin(a) * d, lerp(low, top, k) - sag, Math.cos(a) * d];
      },
      low: 0,
      high: long,
      long: (v) => TAU * lerp(out, radius, v / long),
      isClosed: true,
      find: ([x, , z]) => [
        turnOf(Math.atan2(x, z)),
        clamp((out - Math.hypot(x, z)) / (out - radius)) * long,
      ],
    });
    roofOver(this.#site, sheet, this.#seed + 7, { green: 0.34 });
  }

  /** Its dome, with a room of light on top. */
  #cover(body: Sheet, frame: Matrix4): void {
    const site = this.#site;
    const { rank, decay } = site;
    const seed = this.#seed;
    const radius = this.#radius;
    const high = this.#high;
    const { shape, tall, kind } = this.#dome;
    const brackets = { h: 0.36, out: 0.32, every: 0.75, gone: decay * 0.15 };
    corbels(site, body, high, { ...brackets, seed });
    const cornice = { h: 0.26, deep: 0.7, out: 0.36, long: 0.9 };
    ring(site, body, high + 0.1, { ...cornice, seed, gone: decay * 0.2 });
    const { tip } = roundRoof(site, within(frame, frameAt(0, 0.2, 0, 0)), {
      radius,
      tall,
      seed: seed + 5,
      shape,
      over: 0.16,
      kind,
      green: 0.18,
      hasFinial: false,
    });
    if (rank === 0) return;
    cupola(site, frameAt(0, tip - radius * 0.02, 0, 0), {
      radius: Math.max(0.45, radius * 0.2),
      tall: 1 + radius * 0.26,
      seed: seed + 8,
      shape,
      kind,
    });
  }

  /** Half the dome still stands over the floor, and a tree has grown up into the light that came in. */
  #ruin(frame: Matrix4, top: Top): void {
    const site = this.#site;
    const { rank } = site;
    const seed = this.#seed;
    const radius = this.#radius;
    const raised = this.#raised;
    this.#shell(frame, top);
    const draw = this.#inner;
    const inside = within(this.#base, frameAt(0, 0.1, 0, 0));
    floor(site, inside, radius * 0.93, {
      seed: seed + 3,
      tone: -0.12,
      tufts: Math.round(radius * radius * 12),
    });
    plant(site, draw, {
      x: this.#side * radius * -0.2,
      y: raised,
      z: -radius * 0.1,
      kind: "oak",
      scale: clamp((this.#high + this.#dome.tall) / 8.6, 0.6, 1.7),
      leaves: 7000 + rank * 4500,
    });
    const spots = Array.from({ length: 5 + rank * 2 }, (): Bedded => ({
      x: wobble(draw, radius) * 1.3,
      z: wobble(draw, radius) * 1.3,
      y: raised + 0.1,
      back: draw(),
    }));
    garden(site, spots, draw);
  }

  /** One great curved shell, highest behind the door, its torn edge falling away on both sides. */
  #shell(frame: Matrix4, top: Top): void {
    const site = this.#site;
    const seed = this.#seed;
    const radius = this.#radius;
    const high = this.#high;
    const { tall } = this.#dome;
    const middle = 0.5 - this.#side * 0.2;
    const long = Math.hypot(radius, tall) * 1.1;
    const aside = (t: number): number =>
      Math.abs(((((t - middle) % 1) + 1.5) % 1) - 0.5);
    const edge = (t: number): number =>
      long *
        (0.98 -
          3.1 * aside(t) ** 1.5 * (1 + 0.5 * (noise(t * 3 + seed, 2) - 0.5)) +
          0.16 * (noise(t * 13 + seed, 5) - 0.5) +
          0.09 * (noise(t * 37 + seed, 9) - 0.5)) -
      0.4;
    const shell = (t: number, v: number): number =>
      Math.min((edge(t) - v) * 0.7, (top(t) - high + 0.1) * 2);
    const dome = roundRoof(site, within(frame, frameAt(0, -0.1, 0, 0)), {
      radius,
      tall,
      seed: seed + 5,
      shape: "dome",
      over: 0.05,
      isStone: true,
      green: 0.3,
      hasFinial: false,
      ribs: 0,
      field: shell,
    });
    const { sheet } = dome;
    teeth(site, sheet, dome.skin, seed + 6, {
      thick: 0.26,
      size: 0.6,
      high: 0.26,
      skips: (t, v) => noise(t * 31 + seed, v * 1.3) < 0.56,
    });
    // Bare ribs still reach past it into the sky.
    const { trim, step } = site.hue;
    for (const [off, past] of [
      [-0.15, 0.34],
      [-0.05, 0.16],
      [0.04, 0.2],
      [0.13, 0.42],
    ] as const) {
      const t = turned(middle + off);
      const end = Math.min(long * 0.97, edge(t) + long * past);
      if (top(t) < high) continue;
      const at = (k: number): Vec3 => {
        const v = lerp(0.05, end, k / 16);
        return along(sheet.at(t, v), sheet.normal(t, v), 0.06);
      };
      for (let k = 0; k < 16; k++) {
        const tone = step - 0.05 + wobble(this.#inner, 0.06);
        const [a, b] = [at(k), at(k + 1.03)];
        site.joiner().bar(a, b, 0.2 + radius * 0.022, trim, tone);
      }
    }
    const lip = Array.from(
      { length: 60 },
      (_, i) => middle - 0.3 + (0.6 * i) / 59,
    )
      .filter((t) => shell(turned(t), 0.4) > 0 && noise(t * 9 + seed, 4) > 0.36)
      .map((t) => sheet.at(t, clamp(edge(t), 0.1, long * 0.98)));
    for (let i = 1; i < lip.length; i++) {
      const [a, b] = [lip[i - 1] as Vec3, lip[i] as Vec3];
      if (gapOf(b, a) >= 1.4) continue;
      const how = { per: 170, drop: 1.1, bare: 0.3, wide: 0.4, size: 0.085 };
      garland(site, [a, b], seed + i, how);
    }
  }

  /** Chapels and small towers round it, and its trees. */
  #arms(): void {
    const site = this.#site;
    const { rank } = site;
    const draw = site.draws("arms");
    const chapels = 4 + (rank > 3 ? 2 : 0);
    const many = this.#hasChapels ? chapels : at5([0, 1, 0, 4, 4], rank);
    const drums: {
      readonly x: number;
      readonly z: number;
      readonly r: number;
    }[] = [];
    for (let i = 0; i < many; i++) drums.push(this.#arm(i, many, draw));
    if (rank === 0) return;
    for (const s of rank >= 3 ? SIDES : [this.#side]) {
      const tx = s * (this.#terrace + 1.8);
      const tz = this.#terrace * (rank > 2 ? 0.1 : -0.3);
      const isCrowded = drums.some(
        ({ x, z, r }) => Math.hypot(tx - x, tz - z) < r + 2.5,
      );
      if (isCrowded) continue;
      const usual = ["poplar", "lime"] as const;
      plant(site, draw, {
        x: tx,
        y: 0,
        z: tz,
        kind: rank >= 3 ? "poplar" : oneOf(usual, draw),
        scale: 0.34 + rank * 0.09,
        leaves: 3500 + rank * 1200,
      });
    }
  }

  #arm(
    i: number,
    many: number,
    draw: Draw,
  ): { readonly x: number; readonly z: number; readonly r: number } {
    const radius = this.#radius;
    const isAlone = many === 1;
    const isLow = isAlone || (this.#hasChapels && i % 2 === 0);
    const [a, wide] = this.#armAt(i, many, isLow);
    const d = radius + (this.#porch > 0 ? this.#porch * 0.55 : wide * 0.3);
    turret(this.#site, this.#out(a, d), draw, {
      radius: wide,
      tall: isLow ? this.#walls * 0.8 : this.#high * range(draw, 0.95, 1.3),
      foot: -0.4,
      seed: this.#seed + 20 + i,
      shape: this.#dome.shape,
      steep: 1.3,
      kind: this.#dome.kind,
      ivy: 0.26,
    });
    return { x: Math.sin(a) * d, z: Math.cos(a) * d, r: wide };
  }

  /** Where one of its arms stands round it, and how wide it is. */
  #armAt(
    i: number,
    many: number,
    isLow: boolean,
  ): readonly [a: number, wide: number] {
    const radius = this.#radius;
    if (many === 1) return [this.#side * 1.9, radius * 0.46];
    if (!this.#hasChapels) return [(i + 0.5) * (TAU / many), radius * 0.26];
    const a = lerp(0.98, TAU - 0.98, i / (many - 1));
    return [a, radius * (isLow ? 0.4 : 0.25)];
  }

  #strew(): void {
    const site = this.#site;
    const { rank } = site;
    const many = (site.isRuined ? 14 : 4) + rank * 5;
    rubble(
      site,
      site.draws("rubble"),
      many,
      (draw) => {
        const a = this.#side * 1.9 + wobble(draw, 1.8);
        const d = this.#radius * (0.4 + 0.9 * draw());
        return [Math.sin(a) * d, Math.cos(a) * d];
      },
      { size: 0.55 + rank * 0.07, y: this.#raised },
    );
  }
}

/** Raises a domed hall, and says how far before its middle one arrives. */
export const hall = (site: Site): number => new Hall(site).build();
