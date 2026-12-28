// The watchtower. The least of them is a dovecote or a stub of a tower. From the
// middle weight on there are four plans that differ in outline, and the greatest has
// gathered others round it, joined by a bridge.

import { type Vec3, add, clamp, lerp, oneOf, scale, sub } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { frameAt, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import type { Matrix4 } from "../three.ts";
import { footBeds } from "./beds.ts";
import { ring } from "./courses.ts";
import { garland } from "./garland.ts";
import { bunting, floor, steps, strew, terrace } from "./ground.ts";
import { house } from "./house.ts";
import { door } from "./openings.ts";
import { roofOver } from "./roofs.ts";
import { crown, fit, turret, winding } from "./round.ts";
import {
  type Opening,
  brokenTop,
  drumOf,
  flatOf,
  sheetOf,
  turned,
} from "./sheet.ts";
import { type Site, at5, range, seedOf } from "./site.ts";
import { square } from "./square.ts";
import { type Standing, chapel, jettied, spill, stepped } from "./stages.ts";
import { plant } from "./trees.ts";
import { type Wall, portal, raise, roundWall } from "./walls.ts";

const PLANS = { square, stepped, jettied, chapel } as const;
type PlanName = keyof typeof PLANS;

interface Linked {
  /** Where it lands on either side. */
  readonly from: Vec3;
  readonly to: Vec3;
  /** How high its floor is. */
  readonly y: number;
  readonly seed: number;
}

/** A covered way of stone between two towers, on one arch. */
function link(site: Site, { from, to, y, seed }: Linked, draw: Draw): void {
  const wide = 1.9;
  const by = sub(to, from);
  const long = Math.hypot(by[0], by[2]);
  const frame = frameAt(
    (from[0] + to[0]) / 2,
    0,
    (from[2] + to[2]) / 2,
    Math.atan2(-by[2], by[0]),
  );
  const low = y - long * 0.5 - 0.4;
  const arch: Opening = {
    t: 0.5,
    v: low - 1,
    w: long * 0.82,
    h: y - low + 0.6,
    isArched: true,
    kind: "bare",
  };
  const high = y + 2.3;
  const windows = [0.25, 0.5, 0.75].map((t) => ({
    t,
    v: y + 0.7,
    w: 0.55,
    h: 1.15,
    isArched: true,
    kind: "window" as const,
  }));
  const front = within(frame, frameAt(0, 0, wide / 2, 0));
  const back = within(frame, frameAt(0, 0, -wide / 2, Math.PI));
  const sheets = [front, back].map((at, k) =>
    flatOf(at, long + 0.6, low, high, seed + k),
  );
  for (const [k, sheet] of sheets.entries()) {
    raise(site, sheet, seed + k, {
      openings: [arch, ...windows],
      thick: k > 0 ? 0.2 : wide,
      hasInside: false,
      ivy: 0.3,
      base: -4,
      cell: 0.26,
      ledges: [y],
    });
  }
  for (const sheet of sheets) {
    fit(site, sheet, windows, draw, { lit: 0.8, box: 0.6 });
  }
  for (const sheet of sheets) {
    ring(site, sheet, y + 0.1, { h: 0.2, out: 0.1, seed });
  }
  const reach = wide / 2 + 0.3;
  const slope = Math.hypot(reach, 1.3);
  const whole = long + 0.5;
  for (const s of SIDES) {
    const sheet = sheetOf(frame, {
      at: (t, v) => [
        s * (t - 0.5) * whole,
        high - 0.12 + 1.3 * (v / slope),
        s * reach * (1 - v / slope),
      ],
      low: 0,
      high: slope,
      long: () => whole,
      isClosed: false,
      find: ([x, , z]) => [
        clamp((s * x) / whole + 0.5),
        (1 - Math.abs(z) / reach) * slope,
      ],
    });
    roofOver(site, sheet, seed + 3 + s, { green: 0.3 });
  }
  const [face] = sheets as [(typeof sheets)[number]];
  const line = [face.at(0.02, y + 0.2), face.at(0.98, y + 0.2)];
  const how = { per: 140, drop: 1.4, bare: 0.36, wide: 0.24 };
  garland(site, line, seed + 4, how);
}

/** What has fallen from a tower without a terrace. */
const strewn = (site: Site, side: Side, radius: number): void =>
  strew(site, { ...fallen(site), side, radius, raised: 0, terrace: radius });

/** How many stones have fallen, and how large they are. */
const fallen = (
  site: Site,
): { readonly many: number; readonly size: number } => ({
  many: (site.isRuined ? 16 : 5) + site.rank * 5,
  size: 0.55 + site.rank * 0.06,
});

class Great {
  readonly #site: Site;
  readonly #name: PlanName;
  readonly #radius: number;
  readonly #high: number;
  readonly #seed: number;
  readonly #side: Side;
  readonly #raised: number;
  readonly #terrace: number;
  readonly #base: Matrix4;
  /** The draws of what later hands added. */
  readonly #draw: Draw;

  constructor(site: Site) {
    const { rank, isSlender } = site;
    const design = site.design();
    const draw = site.draws("shape");
    // Its plan turns with its weight, so a greater tower is another building and not a taller one.
    const names = ["square", "jettied", "chapel", "stepped"] as const;
    const nth = (Math.floor(design() * 4) + rank) % 4;
    const table = (of: readonly [number, number, number]): number =>
      of[rank - 2] as number;
    this.#site = site;
    this.#name = names[nth] as PlanName;
    this.#radius =
      table([2.4, 3.05, 3.5]) *
      (isSlender ? 0.88 : 1.1) *
      range(draw, 0.95, 1.06);
    this.#high =
      table([11.5, 16, 21.5]) *
      (isSlender ? 1.14 : 0.92) *
      range(draw, 0.92, 1.08);
    this.#seed = seedOf(draw);
    this.#side = draw() < 0.5 ? -1 : 1;
    this.#raised = table([0.75, 0.95, 1.3]);
    this.#terrace = this.#radius + table([3.5, 4.8, 7.4]);
    this.#base = frameAt(0, this.#raised, 0, 0);
    this.#draw = site.draws("house");
  }

  /** A frame on the terrace, by an angle and how far out it is. */
  #out(a: number, d: number): Matrix4 {
    const at = frameAt(Math.sin(a) * d, 0, Math.cos(a) * d, 0);
    return within(this.#base, at);
  }

  build(): number {
    const site = this.#site;
    const { rank, isRuined } = site;
    const seed = this.#seed;
    const raised = this.#raised;
    const stairReach = terrace(site, {
      radius: this.#terrace,
      high: raised,
      seed: seed + 1,
      gate: 1.8 + 0.3 * rank,
      n: 14 + rank * 5,
    });
    const main = PLANS[this.#name](site, {
      base: this.#base,
      radius: this.#radius,
      high: this.#high,
      seed,
      side: this.#side,
      raised,
      hasDoor: true,
    });
    if (!isRuined) site.post(0, 0, main.reach, this.#high + raised);
    if (this.#name === "square") {
      // A square tower keeps its door in its own porch.
      const draw = this.#draw;
      const front = portal(site, main.door, main.way, 0.7, seed + 2, draw);
      door(site, front, main.way, draw, { deep: 0.4 });
    }
    const foot = within(main.door, frameAt(0, 0, 0.22, 0));
    steps(site, foot, { wide: main.way.w + 1, rise: 0.36, seed });
    if (rank === 4) this.#second();
    this.#turrets(main);
    if (this.#name !== "chapel") this.#cottage(main);
    if (site.isThriving) this.#flags(main);
    this.#trees();
    footBeds(site, site.draws("beds"), main.reach * 1.1, {
      n: 9 + rank * 3,
      y: raised - 0.05,
      clear: 0.62,
    });
    if (site.isDerelict) {
      strew(site, {
        ...fallen(site),
        side: this.#side,
        radius: this.#radius,
        raised,
        terrace: this.#terrace,
      });
    }
    return Math.max(this.#terrace + 2, stairReach + 1.1);
  }

  /** A second tower, of another age and plan, and a covered bridge to it. */
  #second(): void {
    const site = this.#site;
    const draw = this.#draw;
    const radius = this.#radius;
    const raised = this.#raised;
    const all = ["square", "stepped", "jettied"] as const;
    const other = oneOf(
      all.filter((name) => name !== this.#name),
      draw,
    );
    const a = this.#side * range(draw, 1.35, 1.65);
    const d = radius * 2.55;
    const slim = radius * 0.66;
    const high = this.#high * range(draw, 0.55, 0.7);
    const base = this.#out(a, d);
    PLANS[other](site, {
      base,
      radius: slim,
      high,
      seed: this.#seed + 300,
      side: this.#side > 0 ? -1 : 1,
      raised,
      hasDoor: false,
    });
    const { elements: e } = base;
    site.post(e[12], e[14], slim * 1.1, high + raised);
    if (site.isRuined) return;
    const way: Vec3 = [Math.sin(a), 0, Math.cos(a)];
    const y = raised + high * (other === "jettied" ? 0.16 : 0.52);
    const bridge = {
      from: scale(way, radius * 0.8),
      to: scale(way, d - slim * 0.75),
      y: Math.max(raised + 4.6, y),
      seed: this.#seed + 320,
    };
    link(site, bridge, draw);
  }

  #turrets({ half }: Standing): void {
    const site = this.#site;
    const { rank, isRuined } = site;
    if (rank < 3) return;
    const draw = this.#draw;
    const side = this.#side;
    const isSquare = this.#name === "square";
    if (!isSquare) {
      const at = this.#out(side * (rank > 3 ? -2.5 : 2.3), this.#radius * 1.06);
      const tall = this.#high * range(draw, 0.55, 0.72);
      const size = { radius: this.#radius * 0.36, tall, foot: -0.4 };
      turret(site, at, draw, { ...size, seed: this.#seed + 9, ivy: 0.4 });
    }
    if (isRuined || this.#name === "stepped") return;
    const wall = this.#out(-side * 0.62, half * (isSquare ? 1.05 : 0.98));
    const up = frameAt(0, this.#high * 0.29, 0, -side * 0.62);
    turret(site, within(wall, up), draw, {
      radius: 0.72 + rank * 0.08,
      tall: 2.3,
      isHanging: true,
      seed: this.#seed + 15,
      shape: oneOf(["witch", "dome"] as const, draw),
      steep: 1.7,
      ivy: 0.16,
    });
  }

  /** A long low wing that runs back, or a gabled cottage. */
  #cottage({ reach }: Standing): void {
    const site = this.#site;
    const { rank } = site;
    const draw = this.#draw;
    const raised = this.#raised;
    const isLong = draw() < 0.4;
    const [least, most] = isLong ? [1.7, 2] : [1.3, 1.75];
    const a = -this.#side * range(draw, least, most);
    const w = (3 + rank * 0.35) * range(draw, 0.88, 1.12);
    const l = (3.6 + rank * 0.5) * (isLong ? 1.55 : 1);
    const at = this.#out(a, reach + w * 0.4);
    const frame = within(at, frameAt(0, 0, 0.2, a * 0.12));
    const isHigh = !isLong && draw() < (rank > 2 ? 0.6 : 0.35);
    house(site, frame, {
      w,
      l,
      h: 2.4 + (isHigh ? 2.3 : 0),
      rise: w * range(draw, 0.72, 0.95),
      seed: this.#seed + 21,
      foot: -raised - 1.4,
      isPlastered: draw() < 0.7,
      isTimbered: draw() < 0.45,
      hasDoor: true,
      green: 0.34,
      ivy: 0.3,
    });
    const { elements: e } = frame;
    site.solids.push({
      at: [e[12], raised + 1.4, e[14]],
      half: [w / 2, 1.6, l / 2],
      turn: a * 0.12,
    });
  }

  #flags({ reach, front }: Standing): void {
    const site = this.#site;
    const side = this.#side;
    const raised = this.#raised;
    const [x, z] = [side * 0.62 * this.#terrace, 0.72 * this.#terrace];
    const pole: Vec3 = [0.1, 2.7, 0.1];
    site
      .joiner(frameAt(x, raised, z, 0))
      .box([0, 1.3, 0], pole, R.timber, 0.04);
    const from: Vec3 = [
      side * reach * 0.6,
      raised + 4.2 + site.rank * 0.3,
      front * 0.8,
    ];
    bunting(site, from, add([x, raised, z], [0, 2.6, 0]), this.#draw);
  }

  #trees(): void {
    const site = this.#site;
    const { rank } = site;
    const draw = this.#draw;
    const raised = this.#raised;
    const radius = this.#radius;
    if (site.isRuined) {
      const inside = within(this.#base, frameAt(0, 0.25, 0, 0));
      floor(site, inside, radius * 0.9, {
        seed: this.#seed,
        tone: -0.1,
        tufts: 60,
      });
      plant(site, draw, {
        x: -this.#side * radius * 0.1,
        y: raised + 0.2,
        z: -0.1,
        kind: "lime",
        scale: clamp((this.#high * 0.4 + 3 + rank) / 9.5, 0.5, 1.3),
        leaves: 3500 + rank * 3500,
      });
    }
    plant(site, draw, {
      x: this.#side * (this.#terrace - 1.7),
      y: raised - 0.1,
      z: -this.#terrace * (rank === 4 ? 0.55 : 0.3),
      kind: oneOf(["lime", "oak", "birch"] as const, draw),
      scale: 0.36 + rank * 0.08,
      leaves: 4000 + 2500 * rank,
    });
  }
}

/** A small tower that is square, with its door in a porch. */
function smallSquare(
  site: Site,
  radius: number,
  high: number,
  seed: number,
  side: Side,
): number {
  const main = square(site, {
    base: frameAt(0, 0, 0, 0),
    radius: radius * 0.92,
    high,
    seed,
    side,
    raised: 0,
    hasDoor: true,
  });
  const draw = site.draws("house");
  const front = portal(site, main.door, main.way, 0.6, seed + 2, draw);
  door(site, front, main.way, draw, { deep: 0.36 });
  const foot = within(main.door, frameAt(0, 0, 0.22, 0));
  steps(site, foot, { wide: 2, rise: 0.3, seed });
  if (site.isRuined) {
    const tree = { x: 0, y: 0.1, z: 0, kind: "birch", scale: 0.6 } as const;
    plant(site, draw, { ...tree, leaves: 5000 });
  } else site.post(0, 0, radius * 1.1, high);
  footBeds(site, site.draws("beds"), radius * 1.2, { n: 13, clear: 0.6 });
  if (site.isDerelict) strewn(site, side, radius);
  return radius * 1.2 + 2;
}

/** The measures of a dovecote, and of a small watchtower. */
const COTE = { wide: 1.55, tall: 3.7, step: -0.1 } as const;
const WATCH = { wide: 1.95, tall: 7.6, step: 0.22 } as const;

/** A dovecote, or a small tower that keeps watch over one field. */
function small(site: Site): number {
  const { isSlender } = site;
  const { wide, tall } = site.rank > 0 ? WATCH : COTE;
  const draw = site.draws("shape");
  const thin = isSlender ? 0.88 : 1.12;
  const radius = wide * thin * range(draw, 0.95, 1.06);
  const high = tall * (isSlender ? 1.15 : 0.9) * range(draw, 0.93, 1.08);
  const seed = seedOf(draw);
  const side: Side = draw() < 0.5 ? -1 : 1;
  if (site.rank > 0 && draw() < 0.5) {
    return smallSquare(site, radius, high, seed, side);
  }
  return new Round(site, draw, { radius, high, seed, side }).build();
}

/** A small tower that is round. */
class Round {
  readonly #site: Site;
  readonly #radius: number;
  readonly #high: number;
  readonly #seed: number;
  readonly #side: Side;
  readonly #head: "plain" | "jetty";
  readonly #neck: number;
  /** How high it still stands at the least, once it is a ruin. */
  readonly #low: number;
  readonly #openings: readonly Opening[];
  readonly #wall: Wall;
  readonly #inner: Draw;

  constructor(
    site: Site,
    draw: Draw,
    how: Readonly<Record<"radius" | "high" | "seed", number>> & {
      readonly side: Side;
    },
  ) {
    const isTower = site.rank > 0;
    this.#site = site;
    this.#radius = how.radius;
    this.#high = how.high;
    this.#seed = how.seed;
    this.#side = how.side;
    this.#head = isTower ? oneOf(["plain", "jetty"] as const, draw) : "plain";
    this.#neck = how.radius * range(draw, 0.78, 0.88);
    this.#low = isTower ? how.high * 0.42 : 1.6;
    this.#openings = [this.#door, ...(isTower ? this.#windows() : [])];
    this.#wall = this.#raise(draw);
    this.#inner = site.draws("dress");
  }

  get #door(): Opening {
    const { rank } = this.#site;
    return {
      t: 0,
      v: 0.12,
      w: 1 + rank * 0.1,
      h: 1.95 + rank * 0.17,
      isArched: true,
      kind: "door",
      hasPortal: rank > 0,
    };
  }

  #windows(): Opening[] {
    const start = 0.02 * this.#side - 0.24;
    const climbing = { from: 2.9, to: this.#high, w: 0.55, h: 1.03, start };
    return winding(this.#site.draws("windows"), climbing);
  }

  #raise(draw: Draw): Wall {
    const site = this.#site;
    const { rank, care } = site;
    const radius = this.#radius;
    const high = this.#high;
    const seed = this.#seed;
    const profile = [
      [radius * 1.16, -1.6],
      [radius * 1.1, 0.2],
      [radius, 1.7],
      [lerp(radius, this.#neck, 0.6), high * 0.6],
      [this.#neck, high],
    ] as const;
    const base = frameAt(0, 0, 0, 0);
    const whole = drumOf(base, profile, { seed });
    return roundWall(site, base, profile, seed, {
      openings: this.#openings,
      top: site.isRuined
        ? brokenTop(whole, seed, Math.max(2.4, this.#low), high * 0.88, {
            breach: 0.5 - this.#side * range(draw, 0.24, 0.32),
            wide: 0.26,
          })
        : undefined,
      holes: site.isFailing ? 0.7 : undefined,
      thick: 0.42 + rank * 0.07,
      ledges: [high, high * 0.52],
      ivy: at5([0.42, 0.46, 0.42, 0.36, 0.42], care),
      course: 0.3,
      long: 0.56,
      per: 400 - rank * 50,
      leaf: 0.076 + rank * 0.008,
    });
  }

  build(): number {
    const site = this.#site;
    const { rank, decay } = site;
    const radius = this.#radius;
    const high = this.#high;
    const seed = this.#seed;
    const { sheet, field, standing } = this.#wall;
    if (site.isRuined && field !== undefined) {
      site.ring(sheet, field, high * 0.5, 0.4);
    } else site.post(0, 0, radius * 1.12, high);
    const how = { standing, lit: 0.45, box: 0.45 };
    fit(site, sheet, this.#openings, this.#inner, how);
    this.#girdle();
    if (site.isRuined) this.#fillRuin();
    else {
      const base = frameAt(0, 0, 0, 0);
      const crowned = { base, high, neck: this.#neck, head: this.#head };
      const rest = { seed, side: this.#side, body: sheet };
      crown(site, { ...crowned, ...rest }, site.draws("head"));
    }
    const foot = { h: 0.42, out: 0.12, deep: 0.36, from: 0.1, till: 0.9 };
    ring(site, sheet, 0.22, { ...foot, seed, gone: decay * 0.12 });
    const step = sheet.frameAt(0, 0, (rank > 0 ? WATCH : COTE).step);
    steps(site, step, { wide: this.#door.w + 1, rise: 0.36, seed });
    const beds = { n: 9 + rank * 3, clear: 0.52 };
    footBeds(site, site.draws("beds"), radius * 1.12, beds);
    if (site.isDerelict) strewn(site, this.#side, radius);
    return radius + 2;
  }

  /** A course of stone half way up, with green spilling over it. */
  #girdle(): void {
    const site = this.#site;
    const { sheet, field } = this.#wall;
    const seed = this.#seed;
    const y = this.#high * 0.52;
    const course = { h: 0.2, out: 0.08, gone: site.decay * 0.25 };
    ring(site, sheet, y, { ...course, seed, field });
    const base = frameAt(0, 0, 0, 0);
    spill(site, base, sheet.radius(y) + 0.1, y + 0.12, seed + 31, {
      drop: 0.8 + 0.4 * site.rank,
      bare: 0.44,
      held:
        site.isRuined && field !== undefined
          ? (t): number => field(turned(t), y)
          : undefined,
    });
  }

  /** Grass and a birch, where its floor was. */
  #fillRuin(): void {
    const site = this.#site;
    const { rank } = site;
    const ground = { seed: this.#seed, tone: -0.14, tufts: 60 };
    floor(site, frameAt(0, 0.25, 0, 0), this.#radius * 0.92, ground);
    plant(site, this.#inner, {
      x: -this.#side * this.#neck * 0.15,
      y: 0.2,
      z: -0.1,
      kind: "birch",
      scale: clamp((this.#low * 0.55 + 2 + rank) / 8, 0.4, 1.15),
      leaves: 3500 + rank * 2500,
      isFar: true,
    });
  }
}

/** Raises a watchtower, and says how far before its middle one arrives. */
export const tower = (site: Site): number =>
  site.rank < 2 ? small(site) : new Great(site).build();
