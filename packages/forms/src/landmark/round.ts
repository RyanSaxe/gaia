// What round buildings share: windows that wind up with the stair, the heads of
// towers, turrets, battlements and wooden walks.

import { TAU, type Vec3, noise, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import type { Matrix4 } from "../three.ts";
import { ledgeBush } from "./beds.ts";
import { beams, corbels, ring } from "./courses.ts";
import { floor } from "./ground.ts";
import { archway, door, glaze, niche } from "./openings.ts";
import { type RoundShape, roundRoof } from "./roofs.ts";
import {
  type Field,
  type Opening,
  type Profile,
  type Sheet,
  awayFrom,
  brokenTop,
  drumOf,
  turned,
} from "./sheet.ts";
import { type Roof, type Site, range, seedOf } from "./site.ts";
import { dormer, stack } from "./things.ts";
import { portal, roundWall } from "./walls.ts";

interface Winding {
  /** The height it starts and ends at, and how far one window is above the last. */
  readonly from: number;
  readonly to: number;
  readonly every?: number;
  /** How far round the next window is, as a share of a turn, and where the first is. */
  readonly turn?: number;
  readonly start: number;
  readonly w: number;
  readonly h: number;
  /** The share of the places between windows that have a slit. */
  readonly slits?: number;
  /** How many stairs wind up beside each other. */
  readonly stairs?: number;
}

const WINDING = {
  every: 2.5,
  turn: 0.31,
  slits: 0.55,
  stairs: 1,
} as const;

/** Windows that climb a tower with its stair, and slits between them. */
export function winding(draw: Draw, asked: Winding): Opening[] {
  const how = { ...WINDING, ...asked };
  const { from, to, every, turn, start, w, h, slits, stairs } = how;
  const out: Opening[] = [];
  const add = (one: Opening): void => {
    const isClear = out.every(
      ({ t, v }) =>
        Math.abs(v - one.v) > 1.75 ||
        Math.abs(((t - one.t + 1.5) % 1) - 0.5) > 0.09,
    );
    if (isClear) out.push(one);
  };
  for (let k = 0; k < stairs; k++) {
    let t: number = k > 0 ? start + 0.5 : start;
    for (let y = from + k * every * 0.5; y + h < to - 0.35; y += every) {
      t += turn + wobble(draw, 0.07);
      add({
        t: turned(t),
        v: y + wobble(draw, 0.3),
        w: w * range(draw, 0.9, 1.15),
        h: h * range(draw, 0.9, 1.15),
        isArched: draw() < 0.8,
        kind: "window",
      });
      const slit = {
        t: turned(t + 0.42 + 0.12 * draw()),
        v: y + 0.8 + draw() * 0.4,
        w: 0.2,
        h: 0.75,
        isArched: false,
        kind: "slit",
      } as const;
      if (draw() < slits) add(slit);
    }
  }
  return out;
}

/** The two places over the head of an opening that say whether the wall still stands there. */
const overHead = (
  sheet: Sheet,
  { t, v, w, h }: Opening,
): (readonly [t: number, v: number])[] =>
  SIDES.map((k) => [turned(t + (k * w * 0.75) / sheet.long(v)), v + h + 0.25]);

/** The openings of a wall with a door. A window that would take the wall over one side of its head is left out, for a porch stands there. */
export const withDoor = (
  sheet: Sheet,
  way: Opening,
  windows: readonly Opening[],
): Opening[] => [
  way,
  ...windows.filter((window) =>
    overHead(sheet, way).every(
      ([t, v]) => awayFrom(sheet, window, t, v, 0.05) >= 0,
    ),
  ),
];

export interface Fitting {
  /** Meters to where the wall has fallen, if it can have. */
  readonly standing?: Field | undefined;
  /** The shares of its windows that may be lit, and that have flowers, shutters and hoods. */
  readonly lit: number;
  readonly box: number;
  readonly shutter?: number;
  readonly hood?: number;
  /** How far back the glass stands, and how thick the wall is. */
  readonly deep?: number;
  readonly thick?: number;
}

const FITTING = {
  shutter: 0.35,
  hood: 0,
  deep: 0.22,
  thick: 0.5,
} as const;
const SHUTTERS = [R.blue, R.deep, R.clay] as const;

/** Fits glass, shutters, doors and flower boxes into the openings of a wall. In a ruin only their stone is left, and the sky behind. */
export function fit(
  site: Site,
  sheet: Sheet,
  openings: readonly Opening[],
  draw: Draw,
  asked: Fitting,
): void {
  const how = { ...FITTING, ...asked, row: oneOf<number>(SHUTTERS, draw) };
  const { standing } = asked;
  /** Whether the wall over an opening has fallen, so that nothing is left of it. */
  const isLost = (opening: Opening): boolean =>
    standing !== undefined &&
    overHead(sheet, opening).some(([t, v]) => standing(t, v) < 0);
  for (const opening of openings) {
    if (isLost(opening)) continue;
    const { t, v, h, kind, hasPortal } = opening;
    const frame = sheet.frameAt(t, v);
    if (hasPortal === true) {
      const lean = sheet.radius(v) - sheet.radius(v + h) + how.thick + 0.35;
      const seed = seedOf(draw);
      const front = portal(site, frame, opening, lean, seed, draw);
      door(site, front, opening, draw, { deep: 0.4 });
    } else if (kind === "niche") {
      niche(site, frame, opening, draw, draw() < how.lit);
    } else if (kind === "door") {
      const radius = sheet.radius(v + h * 0.7);
      door(site, frame, opening, draw, sheet.isRound ? { radius } : {});
    } else if (kind === "bare" || site.isRuined) {
      archway(site, frame, opening, draw);
    } else pane(site, frame, opening, draw, how);
  }
}

/** Glazes a window or a slit, dressed as chance has it. */
function pane(
  site: Site,
  frame: Matrix4,
  opening: Opening,
  draw: Draw,
  how: Required<Omit<Fitting, "standing">> & { readonly row: number },
): void {
  if (opening.kind === "slit") {
    const hasHood = draw() < how.hood;
    glaze(site, frame, opening, draw, { deep: 0.16, hasHood });
    return;
  }
  glaze(site, frame, opening, draw, {
    deep: how.deep,
    isLit: draw() < how.lit,
    hasBox: draw() < how.box,
    shutter: draw() < how.shutter ? how.row : undefined,
    hasHood: draw() < how.hood,
  });
}

interface Turret {
  readonly radius: number;
  readonly tall: number;
  readonly seed: number;
  /** How far down it goes. */
  readonly foot?: number;
  readonly shape?: RoundShape;
  /** How high its roof is for its width. Left out, it is drawn. */
  readonly steep?: number;
  readonly hasWindows?: boolean;
  readonly ivy?: number;
  readonly kind?: Roof;
  /** Whether it hangs on a wall, on a corbel of its own. */
  readonly isHanging?: boolean;
}

const TURRET = {
  foot: -1.6,
  ivy: 0.3,
  isHanging: false,
  shape: "witch",
  hasWindows: true,
} as const;

/** The windows of a turret, all on the side that looks out. */
function turretWindows(
  draw: Draw,
  radius: number,
  tall: number,
  isHanging: boolean,
): Opening[] {
  const foot = tall < 7 ? 1.1 : 2.2;
  return winding(draw, {
    from: isHanging ? 0.7 : foot,
    to: tall,
    every: radius > 1.2 ? 1.9 : 2.6,
    w: 0.4 + 0.05 * radius,
    h: 0.85 + 0.1 * radius,
    start: -0.2,
    turn: 0.17,
    slits: 0,
  }).map((o) => ({
    ...o,
    t: turned(o.t > 0.5 ? o.t * 0.4 + 0.6 : o.t * 0.4),
  }));
}

/** A round turret with its own roof, or broken off. */
export function turret(
  site: Site,
  frame: Matrix4,
  draw: Draw,
  asked: Turret,
): void {
  const how = { ...TURRET, kind: site.roof, ...asked };
  const { radius, tall, seed, foot, ivy, isHanging, shape, kind } = how;
  const { steep = range(draw, 2, 2.8) } = asked;
  const profile: Profile = isHanging
    ? [
        [radius * 0.25, -radius * 1.5],
        [radius, 0],
        [radius, tall],
      ]
    : [
        [radius * 1.12, foot],
        [radius, 1],
        [radius * 0.95, tall],
      ];
  const whole = drumOf(frame, profile, { seed });
  const openings = how.hasWindows
    ? turretWindows(draw, radius, tall, isHanging)
    : [];
  const { sheet, standing } = roundWall(site, frame, profile, seed, {
    openings,
    top: site.isRuined
      ? brokenTop(whole, seed + 2, tall * 0.4, tall * 0.95, { breach: 0.6 })
      : undefined,
    ivy,
    thick: 0.3,
    ledges: [tall],
    per: 220,
    base: isHanging ? -9 : 0,
  });
  const fitting = { standing, lit: 0.35, box: 0.2, shutter: 0 };
  fit(site, sheet, openings, draw, fitting);
  const { elements: e } = frame;
  site.post(e[12], e[14], radius * 1.1, tall);
  if (site.isRuined) return;
  ring(site, sheet, tall - 0.1, { h: 0.24, out: 0.12, seed });
  roundRoof(site, within(frame, frameAt(0, tall, 0, 0)), {
    radius,
    tall: radius * steep,
    seed: seed + 11,
    over: 0.28,
    green: 0.2,
    shape,
    kind,
  });
}

/** Battlements round a flat roof: a low wall whose merlons stand above it. */
export function merlons(
  site: Site,
  frame: Matrix4,
  radius: number,
  parapet: number,
  seed: number,
): void {
  const rise = 0.7;
  const k = Math.max(6, Math.round((radius * TAU) / 1.9));
  const profile = [
    [radius, 0],
    [radius, parapet + rise + 0.05],
  ] as const;
  roundWall(site, frame, profile, seed + 3, {
    top: (t) => {
      const x = turned(t) * k;
      if (x % 1 >= 0.56) return parapet;
      const isLost = noise(Math.floor(x) * 3.7, seed) < site.decay * 0.6;
      return isLost ? parapet * 0.9 : parapet + rise;
    },
    thick: 0.34,
    hasInside: true,
    isClean: true,
    ivy: site.wild * 0.3,
    cell: 0.17,
    base: -4,
    course: 0.3,
    long: 0.5,
  });
  const top = within(frame, frameAt(0, 0.12, 0, 0));
  floor(site, top, radius - 0.1, { row: R.earth, tone: -0.1, seed });
  const foot = drumOf(
    frame,
    [
      [radius, -0.2],
      [radius, parapet],
    ],
    { seed },
  );
  ring(site, foot, 0.06, { h: 0.2, out: 0.08, seed });
}

/** A walk of boards on struts round a wall, with a rail. */
export function balcony(
  site: Site,
  frame: Matrix4,
  inner: number,
  outer: number,
  draw: Draw,
): void {
  const n = Math.round(outer * 5.2);
  const at = (i: number, y: number): Vec3 => {
    const a = (i / n) * TAU;
    return placeIn(frame, Math.sin(a) * outer, y, Math.cos(a) * outer);
  };
  for (let i = 0; i < n; i++) {
    if (draw() < site.decay * 0.5) continue;
    const joiner = site.joiner(within(frame, frameAt(0, 0, 0, (i / n) * TAU)));
    const size: Vec3 = [(TAU * outer) / n - 0.02, 0.07, outer - inner + 0.1];
    const tone = 0.02 + wobble(draw, 0.1);
    joiner.box([0, -0.05, (inner + outer) / 2], size, R.timber, tone);
    if (i % 2 === 0) {
      const [low, high]: [Vec3, Vec3] = [
        [0, -0.7, inner - 0.02],
        [0, -0.1, outer - 0.1],
      ];
      joiner.bar(low, high, 0.1, R.timber, -0.04);
    }
    const free = site.joiner();
    const post = i % 2 > 0 ? 0.045 : 0.08;
    free.bar(at(i, 0), at(i, 0.95), post, R.timber, 0.03);
    free.bar(at(i, 0.95), at(i + 1, 0.95), 0.08, R.timber, 0.06);
    free.bar(at(i, 0), at(i + 1, 0), 0.09, R.timber, 0);
  }
}

/** The head of a tower: plain, a jettied timber room, a lantern gallery with a balcony, or a crown of merlons. */
type Head = "plain" | "jetty" | "gallery" | "crown";

interface Crowned {
  readonly base: Matrix4;
  /** How high the tower is, and how wide at its top. */
  readonly high: number;
  readonly neck: number;
  readonly head: Head;
  readonly seed: number;
  readonly side: Side;
  readonly body: Sheet;
}

/** Where the roof of a tower stands: how high, and how wide. */
type Eave = readonly [y: number, wide: number];

function plainHead(
  site: Site,
  { high, neck, seed, body }: Crowned,
  draw: Draw,
): Eave {
  const gone = site.decay * 0.2;
  ring(site, body, high - 0.14, { h: 0.28, out: 0.14, seed, gone });
  if (site.rank === 0) {
    // Holes for doves.
    for (let i = 0; i < 10; i++) {
      const y = high - 1.05 + (i % 2) * 0.38;
      const hole = { w: 0.2, h: 0.28, isArched: true };
      glaze(site, body.frameAt((i + 0.5) / 10, y), hole, draw, { deep: 0.02 });
    }
  }
  return [high, neck];
}

/** A room that leans out all round, of timber or of stone. */
function room(
  site: Site,
  { base, high, neck, head, seed, body }: Crowned,
  draw: Draw,
): Eave {
  const { rank, hue } = site;
  const tall = [0, 1.7, 2.1, 2.5, 3.2][rank] as number;
  const out = 0.38 + 0.08 * rank;
  const isStone = head === "gallery";
  const frame = within(base, frameAt(0, high, 0, 0));
  const n = 6 + rank * 2;
  corbels(site, body, high - 0.02, {
    h: 0.5 + rank * 0.05,
    out: out + 0.1,
    every: 0.72 + rank * 0.05,
    seed,
    gone: site.decay * 0.12,
  });
  const wide = neck + out;
  const openings = Array.from({ length: n }, (_, i) => ({
    t: (i + 0.0001) / n,
    v: tall * 0.28,
    w: 0.62 + rank * 0.05,
    h: tall * 0.52,
    isArched: isStone,
    kind: "window" as const,
  }));
  const profile = [
    [wide, 0],
    [wide * 1.02, tall],
  ] as const;
  const { sheet } = roundWall(site, frame, profile, seed + 3, {
    openings,
    skin: "plaster",
    ivy: 0,
    thick: 0.25,
    ledges: [tall],
    base: -4,
    cell: 0.3,
  });
  const boards = within(frame, frameAt(0, 0.02, 0, 0));
  floor(site, boards, wide, { row: R.timber, tone: -0.1, seed });
  fit(site, sheet, openings, draw, {
    lit: 0.6,
    box: 0.3,
    shutter: 0,
    deep: 0.1,
  });
  for (let i = 0; i < (isStone ? 0 : n * 2); i++) {
    const joiner = site.joiner(sheet.frameAt((i + 0.5) / (n * 2), 0));
    const size: Vec3 = [0.14, tall, 0.12];
    joiner.box([0, tall / 2, 0.03], size, R.timber, -0.02);
    if (i % 2 === 0) continue;
    const reach = (TAU * wide) / n / 2;
    const top: Vec3 = [-reach * 0.62, tall * 0.27, -0.03];
    joiner.bar([-0.05, 0.1, 0.02], top, 0.1, R.timber, -0.04, 0.07);
  }
  const row = isStone ? hue.trim : R.timber;
  beams(site, sheet, [tall, tall * 0.24], seed, row);
  if (isStone) balcony(site, frame, wide, wide + 0.85, draw);
  return [high + tall, wide];
}

/** A walk behind merlons, with the watch room standing back inside it. */
function watch(
  site: Site,
  { base, high, neck, seed, body }: Crowned,
  draw: Draw,
): Eave {
  const { rank, isTended } = site;
  const out = 0.4 + 0.06 * rank;
  const wide = neck + out;
  const frame = within(base, frameAt(0, high, 0, 0));
  const inner = neck * 0.72;
  const tall = 2 + rank * 0.45;
  const openings = Array.from({ length: 5 }, (_, i) => ({
    t: i / 5,
    v: 0.75,
    w: 0.6 + 0.05 * rank,
    h: 1.25,
    isArched: true,
    kind: "window" as const,
  }));
  corbels(site, body, high - 0.02, {
    h: 0.55,
    out: out + 0.12,
    every: 0.7 + rank * 0.05,
    seed,
  });
  merlons(site, frame, wide, 0.75 + rank * 0.1, seed);
  const profile = [
    [inner, 0],
    [inner, tall],
  ] as const;
  const { sheet } = roundWall(site, frame, profile, seed + 4, {
    openings,
    ivy: 0.12,
    base: -3,
    thick: 0.25,
    ledges: [tall],
  });
  fit(site, sheet, openings, draw, { lit: 0.7, box: 0.2, shutter: 0 });
  for (let i = 0; i < 3 + rank; i++) {
    const a = draw() * TAU;
    if (!isTended && site.wild <= 0.4) continue;
    const d = wide - 0.5;
    const p = placeIn(frame, Math.sin(a) * d, 0.55, Math.cos(a) * d);
    const bloom = isTended ? R.coral : undefined;
    ledgeBush(site, p, 0.42, seed + i, { bloom });
  }
  return [high + tall, inner];
}

export function crown(site: Site, asked: Crowned, draw: Draw): void {
  const { base, head, seed, side } = asked;
  const { rank, isSlender } = site;
  const shape = oneOf(["witch", "witch", "cone"] as const, draw);
  const heads = { plain: plainHead, jetty: room, gallery: room, crown: watch };
  const [y, wide] = heads[head](site, asked, draw);
  const [least, most] = isSlender ? [2.3, 3] : [1.45, 2.1];
  const tall = wide * range(draw, least, most);
  const frame = within(base, frameAt(0, y - 0.05, 0, 0));
  roundRoof(site, frame, {
    radius: wide,
    tall,
    seed: seed + 5,
    over: 0.3 + rank * 0.05,
    shape,
    green: 0.22,
  });
  if (rank < 2 || head === "crown") return;
  const a = side * range(draw, 0.2, 0.5);
  const d = wide * (shape === "witch" ? 0.8 : 0.94);
  const at = frameAt(Math.sin(a) * d, tall * 0.12, Math.cos(a) * d, a);
  dormer(site, within(frame, at), {
    w: 0.62 + rank * 0.08,
    h: 0.8 + rank * 0.1,
    deep: wide * 0.65,
    seed: seed + 6,
  });
  const beside = frameAt(-side * wide * 0.45, 0, -wide * 0.2, 0);
  stack(site, within(frame, beside), {
    y: [tall * 0.25, tall * 0.62],
    seed: seed + 7,
    w: 0.55 + rank * 0.04,
  });
}
