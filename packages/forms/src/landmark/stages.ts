// Round towers of three plans: one that steps back in stages with a garden on each,
// one with timbered rooms built out round its middle, and one with a chapel grown
// against its side.

import { TAU, type Vec3, clamp, lerp, oneOf } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import type { Side } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import type { Matrix4 } from "../three.ts";
import { ledgeBush } from "./beds.ts";
import { beams, corbels, ring } from "./courses.ts";
import { garland } from "./garland.ts";
import { floor } from "./ground.ts";
import { house } from "./house.ts";
import { roofOver, roundRoof } from "./roofs.ts";
import { crown, fit, winding, withDoor } from "./round.ts";
import {
  type Opening,
  type Profile,
  type Sheet,
  type Top,
  brokenTop,
  drumOf,
  sheetOf,
  standingOn,
  turnOf,
  turned,
} from "./sheet.ts";
import { type Site, at5, range } from "./site.ts";
import { buttress } from "./things.ts";
import { plant } from "./trees.ts";
import { type Wall, roundWall } from "./walls.ts";

/** What a tower is raised from. */
export interface Planned {
  /** The middle of its foot. */
  readonly base: Matrix4;
  readonly radius: number;
  readonly high: number;
  readonly seed: number;
  readonly side: Side;
  /** How high the terrace is that it stands on. */
  readonly raised: number;
  readonly hasDoor: boolean;
}

/** What whoever builds on needs to know of a tower. */
export interface Standing {
  /** Its doorway, and the frame that is in. */
  readonly way: Opening;
  readonly door: Matrix4;
  /** How far its front is from its middle, and its wall, and how far it reaches all round. */
  readonly front: number;
  readonly half: number;
  readonly reach: number;
}

/** The doorway of a great tower. */
export const doorway = ({ rank }: Site, t: number): Opening => ({
  t,
  v: 0.12,
  w: 1.05 + rank * 0.12,
  h: 2 + rank * 0.18,
  isArched: true,
  kind: "door",
});

interface Spill {
  readonly drop: number;
  readonly bare: number;
  readonly per?: number;
  readonly wide?: number;
  readonly size?: number;
  /** In how many steps it goes round. */
  readonly steps?: number;
  /** Above 0 where the ledge still stands, by the place in a turn. */
  readonly held?: ((t: number) => number) | undefined;
}

/** Leaves and roses that pour from a ledge round a tower. */
export function spill(
  site: Site,
  frame: Matrix4,
  radius: number,
  y: number,
  seed: number,
  { held, steps: n = 40, ...how }: Spill,
): void {
  let run: Vec3[] = [];
  for (let i = 0; i <= n; i++) {
    const isHeld = held === undefined || held(i / n) > 0;
    const a = (i / n) * TAU;
    if (isHeld) {
      const [x, z] = [Math.sin(a) * radius, Math.cos(a) * radius];
      run.push(placeIn(frame, x, y, z));
    }
    if (run.length > 1 && (!isHeld || i === n)) {
      garland(site, run, seed + i, { wide: 0.3, size: 0.082, ...how });
    }
    if (!isHeld) run = [];
  }
}

/** What the walls of these towers have in common. */
const wallOf = (
  site: Site,
): {
  readonly holes: number | undefined;
  readonly thick: number;
  readonly ivy: number;
  readonly per: number;
  readonly leaf: number;
} => ({
  holes: site.isFailing ? 0.74 : undefined,
  thick: 0.42 + 0.06 * site.rank,
  ivy: at5([0.4, 0.44, 0.36, 0.26, 0.34], site.care),
  per: 340 - site.rank * 45,
  leaf: 0.08 + site.rank * 0.007,
});
const FOOT = {
  h: 0.44,
  out: 0.12,
  deep: 0.36,
  from: 0.09,
  till: 0.91,
} as const;

/** Where a ruined tower still stands. */
type Held = (t: number) => number;

interface Stage {
  readonly k: number;
  readonly isLast: boolean;
  readonly frame: Matrix4;
  readonly radius: number;
  readonly h: number;
  /** Where the stage beneath it still stands, in a ruin. */
  readonly under: Held | undefined;
}

/** Two or three round stages, each set back from the one below, with a garden on every shelf. */
class Stepped {
  readonly #site: Site;
  readonly #plan: Planned;
  readonly #draw: Draw;
  readonly #way: Opening;

  constructor(site: Site, plan: Planned) {
    this.#site = site;
    this.#plan = plan;
    this.#draw = site.draws(`stepped ${plan.seed}`);
    this.#way = { ...doorway(site, 0), hasPortal: plan.hasDoor };
  }

  build(): Standing {
    const { base, high, radius } = this.#plan;
    const draw = this.#draw;
    const n = high > 9 && (draw() * 7) % 1 < 0.6 ? 3 : 2;
    // How much of its height the first stage takes, and how far each stage steps in.
    const low = range(draw, 0.3, 0.52);
    const shares =
      n === 3
        ? [low, (1 - low) * 0.56, (1 - low) * 0.44]
        : [low + 0.08, 0.92 - low];
    const back = range(draw, 0.62, 0.78);
    const foot = radius * 1.22;
    let [y, wide] = [0, foot];
    let under: Held | undefined;
    let door = base;
    for (const [k, share] of shares.entries()) {
      const h = high * share;
      const frame = within(base, frameAt(0, y, 0, 0));
      const isLast = k === n - 1;
      const stage = { k, isLast, frame, radius: wide, h, under };
      const { sheet, field } = this.#raise(stage);
      if (k === 0) door = sheet.frameAt(0, 0);
      under =
        this.#site.isRuined && field !== undefined
          ? (t): number => field(turned(t), h - 0.5)
          : undefined;
      if (isLast) this.#roof(stage);
      else this.#shelf({ ...stage, under }, wide * back, y);
      y += h;
      wide *= back;
    }
    const reach = foot;
    return { way: this.#way, door, front: foot * 1.14, half: foot, reach };
  }

  #openings(sheet: Sheet, k: number, h: number): Opening[] {
    const { rank } = this.#site;
    const isFoot = k === 0;
    const windows = winding(this.#draw, {
      from: isFoot ? 2.9 : 0.8,
      to: h,
      every: 2.3,
      w: 0.55 + 0.04 * rank,
      h: 1.05 + 0.06 * rank,
      start: -0.12 + 0.2 * k,
      turn: 0.2,
      slits: 0.2,
      stairs: 2,
    });
    const hasDoor = isFoot && this.#plan.hasDoor;
    return hasDoor ? withDoor(sheet, this.#way, windows) : windows;
  }

  #raise(stage: Stage): Wall {
    const site = this.#site;
    const { k, frame, radius, h } = stage;
    const { seed, hasDoor, raised } = this.#plan;
    const [foot, low, knee] = k === 0 ? [1.14, -0.6, 1.05] : [1.02, -0.4, 1];
    const profile: Profile = [
      [radius * foot, low],
      [radius * knee, h * 0.25],
      [radius * 0.97, h],
    ];
    const whole = drumOf(frame, profile, { seed: seed + k });
    const openings = this.#openings(whole, k, h);
    const wall = roundWall(site, frame, profile, seed + k * 7, {
      ...wallOf(site),
      openings,
      top: this.#broken(whole, stage),
      ledges: [h],
    });
    const { sheet, field, standing } = wall;
    const draw = this.#draw;
    fit(site, sheet, openings, draw, {
      standing,
      lit: 0.45,
      box: 0.45,
      shutter: 0.3,
    });
    if (k === 0) ring(site, sheet, 0.24, { ...FOOT, seed });
    if (site.isRuined) {
      const isWalked = k === 0 && hasDoor && field !== undefined;
      if (isWalked) site.ring(sheet, field, h + raised, 0.4);
      return wall;
    }
    corbels(site, sheet, h, {
      h: 0.36,
      out: 0.32,
      every: 0.72,
      seed: seed + k,
    });
    const gone = site.decay * 0.2;
    const shelf = { h: 0.26, deep: 0.6, out: 0.36, long: 0.8, gone };
    ring(site, sheet, h + 0.1, { ...shelf, seed: seed + k });
    return wall;
  }

  /** How high a stage still stands, in a ruin. */
  #broken(whole: Sheet, { k, isLast, h, under }: Stage): Top | undefined {
    if (!this.#site.isRuined) return undefined;
    const { seed, side } = this.#plan;
    const low = h * (isLast ? 0.3 : 0.8);
    const high = h * (isLast ? 0.9 : 1.04);
    const top = brokenTop(whole, seed + k * 3, low, high, {
      breach: 0.5 - side * 0.27,
      wide: [0.13, 0.2, 0.3][k] as number,
    });
    if (under === undefined) return top;
    return standingOn(whole, (t) => under(t) > 0, top);
  }

  #roof({ frame, radius, h }: Stage): void {
    if (this.#site.isRuined) return;
    const draw = this.#draw;
    const tall = radius * range(draw, 1.5, 2.4);
    const shape = oneOf(["witch", "cone", "onion"] as const, draw);
    roundRoof(this.#site, within(frame, frameAt(0, h + 0.2, 0, 0)), {
      radius,
      tall,
      seed: this.#plan.seed + 5,
      shape,
      over: 0.34,
      green: 0.22,
    });
  }

  /** The garden on a ledge between two stages. */
  #shelf(
    { k, frame, radius, h, under: held }: Stage,
    next: number,
    y: number,
  ): void {
    const site = this.#site;
    const { rank, isTended } = site;
    const { base, seed, side } = this.#plan;
    const draw = this.#draw;
    floor(site, within(frame, frameAt(0, h + 0.04, 0, 0)), radius, {
      seed: seed + k,
      inner: next * 0.9,
      tufts: Math.round(radius * radius * 8),
      held,
    });
    const edge = within(frame, frameAt(0, h + 0.28, 0, 0));
    const bare = isTended ? 0.42 : 0.34;
    const pouring = { drop: 1.5, bare, held };
    spill(site, edge, radius + 0.3, 0, seed + 30 + k, pouring);
    for (let i = 0; i < 7 + rank; i++) {
      const a = side * 0.5 + (i / (7 + rank)) * TAU + 0.3 * draw();
      if (held !== undefined && held(turnOf(a)) < 0) continue;
      const [x, z] = [Math.sin(a) * radius * 0.88, Math.cos(a) * radius * 0.88];
      this.#shrub(placeIn(frame, x, h + 0.35, z), seed + i * 5 + k);
    }
    const a = side * (k > 0 ? -1.1 : 0.9) * (draw() < 0.5 ? 1 : -1.6);
    if (held !== undefined && held(turnOf(a)) <= 0) return;
    const { elements: e } = base;
    plant(site, draw, {
      x: e[12] + Math.sin(a) * radius * 0.86,
      z: e[14] + Math.cos(a) * radius * 0.86,
      y: e[13] + y + h,
      kind: oneOf(["lime", "birch", "oak"] as const, draw),
      scale: 0.24 + rank * 0.05,
      leaves: 2600 + rank * 600,
    });
  }

  #shrub(p: Vec3, seed: number): void {
    const { isTended, rose } = this.#site;
    const draw = this.#draw;
    const size = range(draw, 0.3, 0.6);
    const hasBloom = isTended && draw() < 0.6;
    const flowers = [rose, R.daisy, R.coral] as const;
    const bloom = hasBloom ? oneOf(flowers, draw) : undefined;
    const row = oneOf([R.leaf, R.moss, R.blue], draw);
    ledgeBush(this.#site, p, size, seed, { n: 300, bloom, row });
  }
}

export const stepped = (site: Site, plan: Planned): Standing =>
  new Stepped(site, plan).build();

/** The body of a tower that isn't stepped: its wall, its windows and the course at its foot. */
function bodyOf(
  site: Site,
  { base, seed, high, side, hasDoor }: Planned,
  draw: Draw,
  {
    profile,
    windows,
    ledge,
    most,
    box,
    shutter,
  }: {
    readonly profile: Profile;
    readonly windows: readonly Opening[];
    readonly ledge: number;
    /** How much of its height a ruin may still have. */
    readonly most: number;
    readonly box: number;
    readonly shutter: number;
  },
): Wall & { readonly way: Opening } {
  const way = { ...doorway(site, 0), hasPortal: hasDoor };
  const whole = drumOf(base, profile, { seed });
  const openings = hasDoor ? withDoor(whole, way, windows) : windows;
  const wall = roundWall(site, base, profile, seed, {
    ...wallOf(site),
    openings,
    top: site.isRuined
      ? brokenTop(whole, seed, high * 0.36, high * most, {
          breach: 0.5 - side * 0.27,
          wide: 0.24,
        })
      : undefined,
    ledges: [high, ledge],
  });
  const { sheet, standing } = wall;
  fit(site, sheet, openings, draw, { standing, lit: 0.45, box, shutter });
  return { ...wall, way };
}

/** A round tower with a ring of timbered rooms built out round its middle, under a skirt of roof, and a lookout on top. */
export function jettied(site: Site, plan: Planned): Standing {
  const { base, radius, high, seed, side, hasDoor, raised } = plan;
  const { rank, isRuined } = site;
  const draw = site.draws(`jettied ${seed}`);
  const neck = radius * 0.74;
  const y = high * 0.4;
  const tall = 2.3 + rank * 0.12;
  const windows = [
    ...winding(draw, {
      from: 2.9,
      to: y,
      every: 2.2,
      w: 0.56 + 0.04 * rank,
      h: 1.05 + 0.05 * rank,
      start: -0.1 * side,
      turn: 0.24,
      slits: 0.3,
      stairs: 2,
    }),
    ...winding(draw, {
      from: y + tall + 1.9,
      to: high,
      every: 2.2,
      w: 0.55,
      h: 1.05,
      start: 0.05,
      turn: 0.21,
      slits: 0.2,
      stairs: 2,
    }),
  ];
  const { sheet, field, way } = bodyOf(site, plan, draw, {
    profile: [
      [radius * 1.16, -0.6],
      [radius * 1.06, 0.6],
      [radius * 0.94, high * 0.4],
      [neck, high * 0.62],
      [neck, high],
    ],
    windows,
    ledge: y,
    most: 0.9,
    box: 0.45,
    shutter: 0.3,
  });
  ring(site, sheet, 0.24, { ...FOOT, seed });
  if (isRuined && field !== undefined) {
    if (hasDoor) site.ring(sheet, field, high * 0.5 + raised, 0.4);
    // The beams that carried the rooms still stand out of the wall.
    for (let i = 0; i < 16; i++) {
      const t = i / 16;
      if (field(t, y) < 0.3 || draw() < 0.35) continue;
      const frame = sheet.frameAt(t, y);
      const end = placeIn(frame, 0, -0.1 * draw(), 0.5 + 0.8 * draw());
      const from = placeIn(frame, 0, 0, -0.3);
      site.joiner().bar(from, end, 0.17, R.timber, -0.02);
    }
    ring(site, sheet, y - 0.2, { h: 0.24, gone: 0.3, seed, field });
  } else {
    jetty(site, plan, sheet, y, tall, draw);
    const middle = lerp(y + tall + 1.5 + 0.12 * rank, high, 0.5);
    const gone = site.decay * 0.2;
    ring(site, sheet, middle, { h: 0.24, out: 0.1, seed, gone });
    const edge = sheet.radius(middle) + 0.12;
    const pouring = { drop: 1.2, bare: 0.44 };
    spill(site, base, edge, middle + 0.14, seed + 35, pouring);
    const head = oneOf(["gallery", "crown", "plain"] as const, draw);
    crown(site, { base, high, neck, head, seed, side, body: sheet }, draw);
  }
  return {
    way,
    door: sheet.frameAt(0, 0),
    front: radius * 1.16,
    half: radius,
    reach: radius * 1.05,
  };
}

/** The ring of rooms round a tower at a height, and the skirt of roof over them. */
function jetty(
  site: Site,
  { base, seed }: Planned,
  body: Sheet,
  y: number,
  tall: number,
  draw: Draw,
): void {
  const { rank } = site;
  const inner = body.radius(y);
  const wide = inner + 0.85 + 0.12 * rank;
  const frame = within(base, frameAt(0, y, 0, 0));
  const n = Math.round(wide * 3.4);
  const openings = Array.from({ length: n }, (_, i) => ({
    t: (i + 0.0001) / n,
    v: tall * 0.32,
    w: 0.62 + 0.03 * rank,
    h: tall * 0.46,
    isArched: false,
    kind: "window" as const,
  })).filter((_, i) => i % 3 !== 2);
  const profile = [
    [wide, 0],
    [wide * 1.02, tall],
  ] as const;
  const { sheet } = roundWall(site, frame, profile, seed + 3, {
    openings,
    skin: "plaster",
    ivy: 0.04,
    thick: 0.22,
    ledges: [tall],
    base: -4,
    cell: 0.28,
  });
  const boards = within(frame, frameAt(0, 0.02, 0, 0));
  floor(site, boards, wide, { row: R.timber, tone: -0.12, seed });
  fit(site, sheet, openings, draw, {
    lit: 0.6,
    box: 0.4,
    shutter: 0,
    deep: 0.1,
  });
  for (let i = 0; i < n * 2; i++) {
    const joiner = site.joiner(sheet.frameAt((i + 0.5) / (n * 2), 0));
    const size: Vec3 = [0.13, tall, 0.12];
    joiner.box([0, tall / 2, 0.03], size, R.timber, -0.02);
    if (i % 2 > 0) continue;
    const foot: Vec3 = [0, -1.05, -(wide - inner) + 0.04];
    joiner.bar(foot, [0, -0.04, -0.05], 0.15, R.timber, -0.05);
  }
  beams(site, sheet, [tall, tall * 0.27], seed, R.timber);
  const out = wide + 0.42;
  const up = 1.5 + 0.12 * rank;
  const top = body.radius(y + tall + up) - 0.04;
  const long = Math.hypot(out - top, up);
  const skirt = sheetOf(frame, {
    at: (t, v) => {
      const k = v / long;
      const a = t * TAU;
      const d = lerp(out, top, k);
      return [Math.sin(a) * d, tall - 0.12 + up * k ** 1.2, Math.cos(a) * d];
    },
    low: 0,
    high: long,
    long: (v) => TAU * lerp(out, top, v / long),
    isClosed: true,
    find: ([x, , z]) => [
      turnOf(Math.atan2(x, z)),
      clamp((out - Math.hypot(x, z)) / (out - top)) * long,
    ],
  });
  roofOver(site, skirt, seed + 7, { green: 0.3 });
}

/** A round tower with a tall chapel grown against it, its nave as high as half the tower. */
export function chapel(site: Site, plan: Planned): Standing {
  const { base, radius, high, seed, side, hasDoor, raised } = plan;
  const { rank, isRuined, isTended, decay } = site;
  const draw = site.draws(`chapel ${seed}`);
  const neck = radius * 0.86;
  const bell = high - 2.9;
  const windows = [
    ...winding(draw, {
      from: 3,
      to: bell,
      every: 2.3,
      w: 0.56 + 0.04 * rank,
      h: 1.1 + 0.05 * rank,
      start: -0.14 * side,
      turn: 0.22,
      slits: 0.3,
      stairs: 2,
    }),
    ...Array.from({ length: 7 }, (_, i) => ({
      t: (i + 0.5) / 7,
      v: bell + 0.45,
      w: neck * 0.42,
      h: 1.9,
      isArched: true,
      kind: "window" as const,
    })),
  ];
  const { sheet, field, way } = bodyOf(site, plan, draw, {
    profile: [
      [radius * 1.12, -0.6],
      [radius * 1.04, 0.6],
      [radius, 2],
      [neck, high],
    ],
    windows,
    ledge: bell,
    most: 0.92,
    box: 0.35,
    shutter: 0.2,
  });
  const pour = (
    y: number,
    off: number,
    up: number,
    own: number,
    how: Spill,
  ): void => spill(site, base, sheet.radius(y) + off, y + up, seed + own, how);
  if (!isRuined) pour(high * 0.5, 0.12, 0.14, 33, { drop: 1.3, bare: 0.46 });
  for (const v of [bell, high * 0.5, ...(high > 15 ? [high * 0.7] : [])]) {
    const gone = decay * 0.2;
    ring(site, sheet, v, { h: 0.24, out: 0.1, seed, field, gone });
  }
  ring(site, sheet, 0.24, { ...FOOT, seed });
  if (isRuined) {
    if (hasDoor && field) site.ring(sheet, field, high * 0.5 + raised, 0.4);
  } else {
    corbels(site, sheet, high, { h: 0.4, out: 0.34, every: 0.7, seed });
    const cornice = { h: 0.26, deep: 0.6, out: 0.38, gone: decay * 0.2 };
    ring(site, sheet, high + 0.1, { ...cornice, seed });
    const tall = neck * range(draw, 1.7, 2.6);
    roundRoof(site, within(base, frameAt(0, high + 0.2, 0, 0)), {
      radius: neck + 0.1,
      tall,
      seed: seed + 5,
      shape: oneOf(["witch", "onion", "cone"] as const, draw),
      over: 0.36,
      green: 0.22,
    });
    pour(bell, 0.1, 0.16, 31, { drop: 1.7, bare: isTended ? 0.44 : 0.36 });
  }
  nave(site, plan, draw);
  return {
    way,
    door: sheet.frameAt(0, 0),
    front: radius * 1.12,
    half: radius,
    reach: radius * 1.05,
  };
}

/** The nave runs back from the side of its tower, its gable to the front. */
function nave(
  site: Site,
  { base, radius, high, seed, side, raised }: Planned,
  draw: Draw,
): void {
  const w = radius * 1.55;
  const l = radius * 2.6;
  const h = high * 0.3;
  const beside = -side * (radius * 0.82 + w * 0.42);
  const frame = within(base, frameAt(beside, 0, -l * 0.12, 0));
  const rise = w * range(draw, 0.95, 1.3);
  house(site, frame, {
    w,
    l,
    h,
    rise,
    seed: seed + 21,
    foot: -raised - 1.4,
    isPlastered: false,
    hasDoor: true,
    hasChimney: false,
    green: 0.3,
    ivy: 0.34,
    lit: 0.8,
    floors: 1,
    hasAttic: false,
    great: {
      v: h * 0.72,
      w: w * 0.3,
      h: Math.min(h * 0.28 + rise * 0.42, w * 0.85),
    },
  });
  const { elements: e } = frame;
  site.solids.push({
    at: [e[12], raised + h / 2, e[14]],
    half: [w / 2, h / 2, l / 2],
    turn: 0,
  });
  for (const k of [-0.3, 0.3]) {
    const turn = (-side * Math.PI) / 2;
    const at = frameAt(-side * (w / 2 - 0.1), 0, k * l, turn);
    buttress(site, within(frame, at), {
      h: h * 0.85,
      w: 0.7,
      deep: 0.9,
      seed: seed + 40 + k * 10,
      foot: -0.4,
    });
  }
}
