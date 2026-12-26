// Whole walls, cut, laid, stained and grown over, and what is built with nothing but
// them: a doorway before a leaning wall, and the room of light on a dome.

import {
  TAU,
  type Vec3,
  add,
  along,
  drawsFrom,
  fbm,
  lerp,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { cylinderOf } from "../bodies.ts";
import { frameAt, placeIn, wayIn, within } from "../home/space.ts";
import { SIDES } from "../home/volumes.ts";
import type { Mesh } from "../mesh.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import type { Matrix4 } from "../three.ts";
import { ledgeBush } from "./beds.ts";
import { climb, crest } from "./climb.ts";
import { ring, teeth } from "./courses.ts";
import { skirt } from "./foot.ts";
import { garland } from "./garland.ts";
import type { Gap } from "./openings.ts";
import { type Roofed, type RoundShape, roundRoof } from "./roofs.ts";
import {
  type Field,
  type Opening,
  type Profile,
  type Sheet,
  type Top,
  awayFrom,
  drumOf,
  flatOf,
} from "./sheet.ts";
import type { Roof, Site } from "./site.ts";
import { type Edge, type Shade, type Skin, skin } from "./skin.ts";
import { stones } from "./stones.ts";
import { bareness, cracks, stain, weather } from "./weather.ts";

export interface WallAsked {
  readonly openings?: readonly Opening[];
  /** How high it stands at each place, and whether that is how it was built and not where it broke. */
  readonly top?: Top | undefined;
  readonly isClean?: boolean;
  /** How whole it is where holes have opened in it, about 1. */
  readonly holes?: number | undefined;
  readonly thick?: number;
  readonly hasInside?: boolean;
  /** Whether it is seen from both sides alike. */
  readonly isTwin?: boolean;
  readonly ledges?: readonly number[];
  /** How much ivy climbs it, where from, how thick, how high and how large its leaves are. */
  readonly ivy?: number;
  readonly from?: number | "both";
  readonly per?: number;
  readonly reach?: number;
  readonly leaf?: number;
  /** How high a course is and how long a stone, and how much of them is drawn. */
  readonly course?: number;
  readonly long?: number;
  readonly drawn?: number;
  readonly skin?: "stone" | "plaster" | "boards";
  readonly tone?: number;
  /** How high up it the ground is, and how far the damp goes. */
  readonly base?: number;
  readonly foot?: number;
  readonly cell?: number;
  /** How high grass stands on its broken edge. */
  readonly grass?: number;
  /** Whether it stops short at both ends. */
  readonly hasEnds?: boolean;
  /** Meters to whatever else is built against it, where nothing climbs. */
  readonly taken?: Field | undefined;
}

const WALL = {
  openings: [],
  isClean: false,
  thick: 0.4,
  isTwin: false,
  ledges: [],
  ivy: 0.3,
  leaf: 0.1,
  course: 0.36,
  long: 0.66,
  drawn: 0.5,
  skin: "stone",
  tone: 0,
  base: 0,
  cell: 0.32,
  grass: 0.16,
  hasEnds: false,
} as const;

/** A wall as it was asked for, with what is usual where nothing was said. */
type Walling = WallAsked &
  Required<Pick<WallAsked, keyof typeof WALL | "hasInside">>;

export interface Wall {
  readonly sheet: Sheet;
  /** Meters to its edges, where it has any beyond its sheet. */
  readonly field: Field | undefined;
  /** Meters to where it has fallen or ends, whatever is cut into it. */
  readonly standing: Field | undefined;
  /** Its field, clear of what has fallen and of the stones round its openings. */
  readonly clear: Field | undefined;
  readonly shade: Shade;
  /** Whether there is any wall at a place, as it was built. */
  readonly covers: Skin["covers"];
}

/** How a wall looks from its far side. */
const behind = (sheet: Sheet, thick: number): Sheet => ({
  ...sheet,
  at: (t, v) => along(sheet.at(t, v), sheet.normal(t, v), -thick),
  normal: (t, v) => scale(sheet.normal(t, v), -1),
});

/** The far side of a surface that is `thick` meters deep. */
function backOf({ positions, normals, index }: Mesh, thick: number): Mesh {
  const moved = Float32Array.from(positions);
  for (let i = 0; i < moved.length; i++) {
    moved[i] = (moved[i] as number) - (normals[i] as number) * thick;
  }
  const turned = Float32Array.from(normals, (x) => -x);
  return { positions: moved, normals: turned, index };
}

/** The value of a wall: of its face, of its stones, of the wall beneath them, and where that shows bare. */
interface Shades {
  readonly plain: Shade;
  readonly shade: Shade;
  readonly under: Shade;
  readonly bare: Field | undefined;
}

class Building {
  readonly #site: Site;
  readonly #sheet: Sheet;
  readonly #seed: number;
  readonly #how: Walling;
  readonly #isStone: boolean;
  /** Whether some of it has come down. */
  readonly #isBroken: boolean;
  readonly #standing: Field | undefined;
  readonly #field: Field | undefined;

  constructor(site: Site, sheet: Sheet, seed: number, asked: WallAsked) {
    this.#site = site;
    this.#sheet = sheet;
    this.#seed = seed;
    const how = { hasInside: site.isDerelict, ...WALL, ...asked };
    this.#how = how;
    // A ruin lost its limewash long ago.
    const isWashed = how.skin === "plaster" && !site.isRuined;
    this.#isStone = !isWashed && how.skin !== "boards";
    this.#isBroken =
      (how.top !== undefined && !how.isClean) || how.holes !== undefined;
    this.#standing = this.#standingOf();
    this.#field = this.#fieldOf();
  }

  /** Meters to a hole that has opened in it. */
  #holed(): Field | undefined {
    const { holes } = this.#how;
    if (holes === undefined) return undefined;
    const seed = this.#seed;
    return (t, v) => {
      const [x, y, z] = this.#sheet.at(t, v);
      return 0.5 + (holes - fbm(x / 1.9 + seed, z / 1.9 + y / 1.7, 3)) * 3;
    };
  }

  #standingOf(): Field | undefined {
    const { top, hasEnds } = this.#how;
    const sheet = this.#sheet;
    const holed = this.#holed();
    if (top === undefined && holed === undefined && !hasEnds) return undefined;
    const ending = (t: number, v: number): number =>
      hasEnds ? Math.min(t, 1 - t) * sheet.long(v) - 0.02 : Infinity;
    return (t, v) => {
      const d = Math.min(top === undefined ? 9 : top(t) - v, ending(t, v));
      return holed !== undefined && v > 1.2 ? Math.min(d, holed(t, v)) : d;
    };
  }

  #fieldOf(): Field | undefined {
    const { openings } = this.#how;
    const sheet = this.#sheet;
    const standing = this.#standing;
    if (openings.length === 0) return standing;
    return (t, v) => {
      let d = standing === undefined ? 9 : standing(t, v);
      for (const opening of openings) {
        if (d <= -0.3) break;
        const grow = opening.hasPortal === true ? 0.24 : 0.05;
        d = Math.min(d, awayFrom(sheet, opening, t, v, grow));
      }
      return d;
    };
  }

  /** The value of the wall, darker where mortar shows between bare stones. */
  #shades(): Shades {
    const { ledges, base, tone, foot } = this.#how;
    const site = this.#site;
    const sheet = this.#sheet;
    const seed = this.#seed;
    const how = { ledges, base, tone, foot };
    const plain = weather(site, sheet, seed, how);
    if (!this.#isStone) {
      const shade: Shade = (t, v) => {
        const [value, mix] = plain(t, v);
        return [value + 0.04, mix * 0.4];
      };
      return { plain, shade, under: shade, bare: undefined };
    }
    const bare = bareness(site, sheet, seed, this.#field, base);
    const under: Shade = (t, v) => {
      const [value, mix] = plain(t, v);
      return [value - 0.11 * bare(t, v), mix];
    };
    return { plain, shade: plain, under, bare };
  }

  /** Where the dress of the wall may lie: on what stands, and off its openings. */
  #clear({ stands }: Skin): Field | undefined {
    const { openings, top, holes } = this.#how;
    if (openings.length === 0 && top === undefined && holes === undefined) {
      return undefined;
    }
    const field = this.#field;
    const ajar: Field = (t, v) =>
      openings.reduce(
        (d, o) => Math.min(d, awayFrom(this.#sheet, o, t, v, 0.16)),
        field === undefined ? 9 : field(t, v) + 0.1,
      );
    if (stands === undefined) return ajar;
    return (t, v) => (stands(t, v) ? ajar(t, v) : -1);
  }

  build(): Wall {
    const site = this.#site;
    const sheet = this.#sheet;
    const { cell, thick, hasInside, isTwin, base, ledges } = this.#how;
    const { openings } = this.#how;
    const field = this.#field;
    const shades = this.#shades();
    const laid = skin(site, sheet, {
      cell,
      field,
      thick,
      hasInside,
      row: this.#isStone ? site.hue.main : site.hue.plaster,
      second: R.moss,
      isTwin,
      hasFallen: this.#isBroken,
      shade: shades.under,
      lines: openings,
    });
    const clear = this.#clear(laid);
    this.#face(shades, clear);
    stain(site, sheet, this.#seed, {
      shade: shades.shade,
      field: clear,
      ledges,
      base: Math.max(base, sheet.low),
    });
    if (site.decay > 0.2) {
      const share = 0.12 + 0.3 * site.decay;
      cracks(site, sheet, this.#seed, {
        shade: shades.shade,
        field: clear,
        count: Math.round(sheet.long(sheet.low) * share + 0.4),
      });
    }
    if (hasInside && this.#isStone) this.#inside(shades, clear);
    if (this.#isBroken) this.#edges(laid, clear);
    this.#grow(laid, clear);
    const standing = this.#standing;
    const { covers } = laid;
    return { sheet, field, standing, clear, shade: shades.shade, covers };
  }

  /** The stones, the boards or the limewash of its face. */
  #face({ plain, shade, bare }: Shades, clear: Field | undefined): void {
    const site = this.#site;
    const sheet = this.#sheet;
    const seed = this.#seed;
    const { course, long, drawn, base } = this.#how;
    if (this.#isStone) {
      const how = { shade, field: clear, bare, course, long, drawn };
      stones(site, sheet, seed, how);
      return;
    }
    const row = site.hue.plaster;
    if (this.#how.skin === "boards") {
      // Weatherboards: long planks lapped one over the next, each with the shade of the one above it.
      stones(site, sheet, seed, {
        shade: (t, v) => [plain(t, v)[0], 0],
        field: clear,
        course: 0.23,
        long: 0.8,
        drawn: 0.6,
        row,
        second: row,
        contrast: 0.9,
      });
      return;
    }
    // Old limewash has fallen from the stone in islands.
    const fallen: Field = (t, v) => {
      const [x, y, z] = sheet.at(t, v);
      return (
        fbm(x / 1.5 + seed, z / 1.5 + y / 1.3, 3) +
        0.14 * smooth(1.6, 0, v - base) -
        0.66 +
        0.24 * site.wild
      );
    };
    stones(site, sheet, seed, {
      shade: (t, v) => [plain(t, v)[0] - 0.045, 0],
      field: (t, v) => Math.min(clear ? clear(t, v) : 9, fallen(t, v) * 4),
      course: 0.24,
      long: 0.42,
      drawn: 0.8,
      contrast: 0.7,
      row,
      second: row,
    });
  }

  /** The stones of its far side. */
  #inside({ plain, shade, bare }: Shades, clear: Field | undefined): void {
    const { course, long, drawn, thick, isTwin } = this.#how;
    const dim: Shade = (t, v) => [plain(t, v)[0] * 0.7 - 0.14, 0];
    const back = behind(this.#sheet, thick);
    stones(this.#site, back, this.#seed + 2, {
      shade: isTwin ? shade : dim,
      field: clear,
      bare: isTwin ? bare : undefined,
      course,
      long,
      drawn: drawn * (isTwin ? 1 : 0.6),
      contrast: isTwin ? 0.8 : 0.45,
    });
  }

  /** Whether an edge place lies this near to an opening. */
  #isByOpening(t: number, v: number, far: number): boolean {
    const { openings } = this.#how;
    return openings.some(
      (o) => Math.abs(awayFrom(this.#sheet, o, t, v, 0.05)) < far,
    );
  }

  /** Where it broke: loose and toothed stones, moss and grass, and in a ruin whole bushes. */
  #edges(laid: Skin, clear: Field | undefined): void {
    const site = this.#site;
    const sheet = this.#sheet;
    const { long, course, thick, grass, top, isClean } = this.#how;
    teeth(site, sheet, laid, this.#seed, {
      thick,
      size: long * 0.85,
      high: course,
      field: clear,
      skips: (t, v) => {
        const room = Math.min(t, 1 - t) * sheet.long(v);
        const isAtEnd = !sheet.isClosed && room < 0.1;
        return isAtEnd || this.#isByOpening(t, v, 0.14);
      },
    });
    crest(site, sheet, laid, this.#seed + 5, {
      thick,
      high: grass,
      flower: 0.05,
    });
    const hasTop = top !== undefined && !isClean;
    if (site.isRuined && hasTop) this.#bushes(laid.rims);
  }

  /** In a ruin bushes have seeded themselves wherever the broken top lies level. */
  #bushes(rims: readonly Edge[]): void {
    const sheet = this.#sheet;
    const { rank } = this.#site;
    const draw = drawsFrom(this.#seed + 91);
    const crown = rims.reduce((high, [a]) => Math.max(high, a.v), 0) - 0.9;
    const level = rims.filter(
      ([a, b]) =>
        a.v > 1.4 &&
        a.v < crown &&
        Math.abs(b.v - a.v) < 0.12 &&
        !this.#isByOpening(a.t, a.v, 0.3),
    );
    if (level.length === 0) return;
    for (let i = 0; i < 1 + Math.min(4, sheet.long(sheet.low) / 7); i++) {
      const [a] = level[Math.floor(draw() * level.length)] as Edge;
      const w = (0.28 + 0.4 * draw()) * (1 + 0.16 * rank);
      this.#bush(a, w, i, draw);
    }
  }

  /** Three heaps of unequal size that lean together along the stones, never one round ball. */
  #bush({ t, v }: Edge[0], w: number, i: number, draw: Draw): void {
    const site = this.#site;
    const sheet = this.#sheet;
    const seed = this.#seed;
    const { thick } = this.#how;
    const p = along(sheet.at(t, v), sheet.normal(t, v), -thick / 2);
    const run = normalized(sub(sheet.at(t + 0.01, v), sheet.at(t - 0.01, v)));
    const bloom = draw() < 0.3 ? R.daisy : undefined;
    const turn = draw() < 0.5 ? -1 : 1;
    for (const [off, k, up] of [
      [0, 1, 0.34],
      [0.95, 0.68, 0.02],
      [-0.7, 0.5, -0.02],
    ] as const) {
      const at = add(along(p, run, off * w * turn), [0, w * up, 0]);
      const own = seed + i * 9 + Math.round(k * 10);
      const n = Math.round((150 + 330 * w) * k);
      ledgeBush(site, at, w * k, own, { n, bloom });
    }
    if (draw() >= 0.8) return;
    const half = 0.5 / sheet.long(v);
    garland(site, [sheet.at(t - half, v), sheet.at(t + half, v)], seed + i, {
      per: 210,
      drop: 1.6 + 0.6 * site.rank,
      bare: 0.1,
      wide: 0.24,
      size: 0.085,
    });
  }

  /** Where ivy may climb: not where something else is built against the wall. */
  #climbable(clear: Field | undefined): Field | undefined {
    const { taken } = this.#how;
    if (taken === undefined) return clear;
    if (clear === undefined) return (t, v) => Math.min(9, taken(t, v));
    return (t, v) => Math.min(clear(t, v), taken(t, v));
  }

  /** Whether one sees the back of it: a round ruin stands open. */
  get #isOpen(): boolean {
    const { hasInside, isClean } = this.#how;
    const isRound = this.#sheet.isRound;
    return this.#site.isRuined && hasInside && isRound && !isClean;
  }

  /** What climbs it, on both sides if both are seen, and what grows at its foot. */
  #grow({ outside }: Skin, clear: Field | undefined): void {
    const site = this.#site;
    const sheet = this.#sheet;
    const { thick, ivy: green, leaf, base, isTwin } = this.#how;
    const { from, per, reach } = this.#how;
    const keep = this.#climbable(clear);
    const how = { keep, from, per, reach, size: leaf };
    climb(site, sheet, outside, this.#seed + 8, { ...how, amount: green });
    if (isTwin || this.#isOpen) {
      climb(site, sheet, backOf(outside, thick), this.#seed + 18, {
        ...how,
        amount: isTwin ? green : green * 0.8,
        behind: thick,
      });
    }
    if (sheet.low >= -0.9 || base < 0) return;
    for (const far of isTwin ? [0, thick] : [0]) {
      const foot = { field: clear, behind: far, base: Math.max(0, base) };
      skirt(site, sheet, this.#seed + 4, foot);
    }
  }
}

export const raise = (
  site: Site,
  sheet: Sheet,
  seed: number,
  asked: WallAsked = {},
): Wall => new Building(site, sheet, seed, asked).build();

/** A round wall. */
export const roundWall = (
  site: Site,
  frame: Matrix4,
  profile: Profile,
  seed: number,
  asked: WallAsked = {},
): Wall => raise(site, drumOf(frame, profile, { seed }), seed, asked);

/**
 * A doorway built out from the foot of a leaning wall, as deep as the wall leans, so
 * the arch, its reveal and the way through share one axis. The frame stands at the
 * foot of the wall and looks out. Gives back the frame of its front.
 */
export function portal(
  site: Site,
  frame: Matrix4,
  gap: Gap,
  deep: number,
  seed: number,
  draw: Draw,
): Matrix4 {
  const out = 0.3;
  const { hue, wild, rank } = site;
  const side = 0.62 + 0.13 * rank;
  const wide = gap.w + 2 * side;
  const eave = gap.h + 0.42 + 0.05 * rank;
  const peak = eave + wide * 0.34;
  const front = within(frame, frameAt(0, 0, out, 0));
  raise(site, flatOf(front, wide, -1.6, peak + 0.1, seed), seed, {
    openings: [
      { w: gap.w, h: gap.h, t: 0.5, v: 0, isArched: true, kind: "bare" },
    ],
    top: (t) => lerp(peak, eave, Math.abs(t - 0.5) * 2),
    isClean: true,
    hasEnds: true,
    thick: deep + out,
    hasInside: false,
    ivy: 0.14 + 0.3 * wild,
    course: 0.3,
    long: 0.55,
    cell: 0.22,
    foot: 0.9,
    drawn: 0.6,
    tone: -0.04,
  });
  const joiner = site.joiner(front);
  const n = Math.max(3, Math.round(wide / 0.9));
  for (const s of SIDES) {
    const at = (k: number): Vec3 => [
      s * (wide / 2 + 0.1) * (1 - k),
      lerp(eave - 0.03, peak + 0.04, k),
      -deep / 2 + 0.08,
    ];
    for (let i = 0; i < n; i++) {
      if (draw() < site.decay * 0.25) continue;
      const tone = hue.step - 0.03 + wobble(draw, 0.05);
      const [a, b] = [at(i / n), at((i + 0.98) / n)];
      joiner.bar(a, b, 0.17, hue.trim, tone, deep + out + 0.1);
    }
  }
  joiner.box([0, peak + 0.16, 0.02], [0.3, 0.34, 0.3], hue.trim, hue.step);
  reveal(site, front, gap, deep + out, seed);
  // Its two sides stop a walker, and the way between them is open.
  const { elements: e } = front;
  for (const s of SIDES) {
    site.solids.push({
      at: placeIn(front, (s * (gap.w + side)) / 2, 1, -(deep + out) / 2),
      half: [side / 2, 1.6, (deep + out) / 2],
      turn: Math.atan2(e[8], e[10]),
    });
  }
  const line = [
    placeIn(front, -wide / 2, eave + 0.05, 0.05),
    placeIn(front, 0, peak + 0.1, 0.05),
    placeIn(front, wide / 2, eave + 0.05, 0.05),
  ];
  const bare = site.isTended ? 0.46 : 0.34;
  garland(site, line, seed + 2, { drop: 0.5, bare, wide: 0.24 });
  return front;
}

/** The inner faces of a doorway are laid in courses like its front. */
function reveal(
  site: Site,
  front: Matrix4,
  { w, h }: Gap,
  deep: number,
  seed: number,
): void {
  const draw = drawsFrom(seed + 5);
  const { main, tone } = site.hue;
  const spring = h - w / 2;
  const n = Math.round(spring / 0.32);
  for (const s of SIDES) {
    const line = (y: number, z: number, way: Vec3, long: number): void =>
      site.paint.bags.solids.add({
        p: placeIn(front, s * (w / 2 + 0.03), y, -z),
        n: wayIn(front, -s, 0, 0),
        dir: wayIn(front, ...way),
        w: long,
        h: 0.012 + 0.006 * draw(),
        mark: MARK.streak,
        row: main,
        tone: tone - 0.12 + 0.03 * draw(),
        face: 0,
        lift: 0.012,
        seed: draw(),
      });
    for (let i = 0; i < n; i++) {
      const y = ((i + 0.5) / n) * spring;
      for (let z = -draw() * 0.5; z < deep - 0.1;) {
        const long = 0.35 + 0.45 * draw();
        const a = Math.max(0.05, z);
        const b = Math.min(deep, z + long);
        z += long;
        if (b - a < 0.1) continue;
        line(y - spring / n / 2, (a + b) / 2, [0, 0, 1], (b - a) * 0.55);
        if (b >= deep - 0.1 || draw() >= 0.8) continue;
        line(y, b, UP, (spring / n) * 0.46);
      }
    }
  }
}

interface Cupola {
  readonly radius: number;
  readonly tall: number;
  readonly seed: number;
  readonly shape: RoundShape;
  readonly kind: Roof;
}

/** The room of light on top of a dome: arches all round, glass inside them, and a small dome of its own. */
export function cupola(
  site: Site,
  frame: Matrix4,
  { radius, tall, seed, shape, kind }: Cupola,
): Roofed {
  const n = radius < 0.7 ? 6 : 8;
  const profile = [
    [radius * 1.12, -0.5],
    [radius, 0.05],
    [radius, tall],
  ] as const;
  const { sheet } = roundWall(site, frame, profile, seed, {
    openings: Array.from({ length: n }, (_, i) => ({
      t: i / n,
      v: tall * 0.16,
      w: ((TAU * radius) / n) * 0.6,
      h: tall * 0.66,
      isArched: true,
      kind: "bare",
    })),
    thick: radius * 0.2,
    ivy: 0,
    isClean: true,
    cell: 0.12,
    course: 0.22,
    long: 0.4,
    base: -4,
  });
  if (!site.isRuined) {
    const inner = radius * 0.7;
    const glass = cylinderOf(inner, inner, tall * 0.9, 20, 1, true);
    const tone = site.isTended ? 0.04 : -0.1;
    site.joiner(frame).add(glass.shifted(0, tall * 0.5, 0), R.glass, tone);
  }
  for (const v of [0.06, tall - 0.04]) {
    ring(site, sheet, v, {
      h: 0.13 + radius * 0.05,
      out: 0.1 + radius * 0.05,
      deep: 0.24,
      long: 0.5,
      seed,
    });
  }
  return roundRoof(site, within(frame, frameAt(0, tall, 0, 0)), {
    radius,
    tall: radius * 1.15,
    seed: seed + 1,
    shape,
    over: 0.12,
    kind,
    green: 0.1,
    ribs: n,
  });
}
