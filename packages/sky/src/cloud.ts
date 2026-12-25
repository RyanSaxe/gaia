// One painter for every cloud, and one painting for a cloud's whole life. The
// body and the light in it (`volume.ts`) are only a plan, and strokes are laid
// over it. Each stroke carries its tone for every light, so when the sun moves
// only the values of the marks move, never the marks. Each stroke also knows how
// long it lasts, so a cloud gathers and falls apart dab by dab.

import { type Brushes, type Mark, brushes } from "./marks.ts";
import {
  type Draw,
  between,
  clamp,
  fbm,
  lerp,
  noise,
  smooth,
  strokeDraws,
} from "./numbers.ts";
import { type BodyKind, type Frame, type Shape, shapeOf } from "./shape.ts";
import { Sheet } from "./sheet.ts";
import { type Plan, type Way, planOf } from "./volume.ts";

export type CloudKind = BodyKind | "wisp";

export interface Order {
  readonly seed: number;
  readonly kind: CloudKind;
  /** The cloud's width in pixels. */
  readonly px: number;
  /** The directions it is lit from. */
  readonly ways: readonly Way[];
}

/** A cloud as it is stored. */
export interface Painting {
  readonly w: number;
  readonly h: number;
  readonly frame: Frame;
  readonly cover: Float32Array;
  /** How long each dab lasts, 0 the first to go. */
  readonly lasts: Float32Array;
  /** How much sky each place sees. */
  readonly open: Float32Array;
  /** For each direction, how much of that light a place takes. */
  readonly lights: readonly Float32Array[];
}

interface Painted {
  readonly sheet: Sheet;
  readonly frame: Frame;
}

/** The heaps of the day, which stand on a flat floor. The torn bodies of the evening are painted without the day's hard second tone. */
const DAY: ReadonlySet<CloudKind> = new Set<CloudKind>([
  "cumulus",
  "hump",
  "heap",
  "street",
  "tower",
  "bank",
]);

/** The values of a stroke before those of its lights: how long it lasts, and how much sky it sees. */
const LASTS = 0;
const OPEN = 1;
const FIRST_LIGHT = 2;

/** What the painter does by hand for one light, wherever the stroke lies. */
interface Hand {
  /** How plainly the day's second tone shows, 0 to 1. */
  readonly high: number;
  /** How far an evening sun stands in the body's face, 0 to 1. */
  readonly faced: number;
  /** The shade the floor takes, unless the light comes from below. */
  readonly floorShade: number;
  readonly boost: number;
  readonly highBoost: number;
  /** Against the light only the thinnest edge burns. */
  readonly bite: number;
  /** The half tones a low sun from the front leaves in the shade. */
  readonly fill: number;
}

function handOf(way: Way, kind: BodyKind): Hand {
  const [, away, up] = way;
  const above = 0.4 * smooth(0.25, 0.7, up);
  return {
    high: DAY.has(kind) ? smooth(0.2, 0.45, up) : 0,
    faced:
      kind === "scud" ? 0 : smooth(-0.02, -0.3, away) * smooth(0.45, 0.2, up),
    floorShade: up < 0 ? 0 : 0.14,
    boost: 1 + above + 0.9 * smooth(0.8, 0.98, away),
    highBoost: 1 + above,
    bite: lerp(1, 2.2, smooth(0.25, 0.85, away)),
    fill: 0.24 * smooth(0, -0.6, away) * smooth(0.6, 0.2, up),
  };
}

type Sample = (map: Float32Array, x: number, y: number) => number;

/** One cloud on its easel: its form, its plan and the size of its sheet. */
interface Easel {
  readonly shape: Shape;
  readonly plan: Plan;
  readonly px: number;
  readonly w: number;
  readonly h: number;
  /** The width of the plan's cells in pixels. */
  readonly cell: number;
  /** The seed of the noise under this cloud. */
  readonly s: number;
  readonly hands: readonly Hand[];
  readonly lasts: Float32Array;
  /** Reads a map of the plan at a pixel. */
  readonly at: Sample;
  /** A pixel's place in widths of the cloud. */
  readonly wide: (x: number) => number;
  readonly high: (y: number) => number;
  /** A pixel's height over the floor, as a share of the cloud's. */
  readonly foot: (x: number, y: number) => number;
  /** The least cover of the coat and the strokes, below 1 for thin cloud. */
  readonly thin: number;
}

/** Returns how long each place lasts, 0 the first to go and 1 the last, spread evenly. The thick heart lasts, and the lee side and the floor go first, in bays. */
function lastingOf(shape: Shape, plan: Plan, s: number): Float32Array {
  const { w, h, step, cover } = plan;
  const { tall, slope, way, frame } = shape;
  const reach = Math.max(1, Math.round((0.1 * tall) / step));
  const coverBeside = (x: number, y: number): number => {
    let sum = 0;
    for (let o = 0; o < 25; o++) {
      const X = x + ((o % 5) - 2) * reach;
      const Y = y + (Math.floor(o / 5) - 2) * reach;
      if (X >= 0 && Y >= 0 && X < w && Y < h) {
        sum += cover[Y * w + X] as number;
      }
    }
    return Math.fround(sum / 25);
  };
  const f = 1.9 / tall;
  const strength = new Float32Array(w * h);
  const painted: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = y * w + x;
      if ((cover[o] as number) < 0.05) continue;
      const X = frame[0] + x * step;
      const Y = frame[3] - y * step;
      const side = (X - 0.5) * way;
      const above = (Y - slope * (X - 0.5)) / tall;
      strength[o] =
        0.9 * coverBeside(x, y) -
        0.35 * smooth(-0.1, 0.6, side) -
        0.16 * smooth(0.45, 0, above) +
        (shape.clean ? 1.1 : 1.7) * (fbm(X * f, Y * f * 1.6, s + 61, 4) - 0.5);
      painted.push(o);
    }
  }
  painted.sort((a, b) => (strength[a] as number) - (strength[b] as number));
  const lasts = new Float32Array(w * h).fill(0.5);
  for (const [i, o] of painted.entries()) {
    lasts[o] = i / Math.max(1, painted.length - 1);
  }
  return lasts;
}

function samplerOf(plan: Plan, cell: number, top: number): Sample {
  return (map, x, y) => {
    const u = clamp(x / cell, 0, plan.w - 1.001);
    const v = clamp((y - top) / cell, 0, plan.h - 1.001);
    const i = u | 0;
    const j = v | 0;
    const p = u - i;
    const q = v - j;
    const o = j * plan.w + i;
    return (
      ((map[o] as number) * (1 - p) + (map[o + 1] as number) * p) * (1 - q) +
      ((map[o + plan.w] as number) * (1 - p) +
        (map[o + plan.w + 1] as number) * p) *
        q
    );
  };
}

function easelOf(kind: BodyKind, { seed, px, ways }: Order): Easel {
  const shape = shapeOf(seed, kind);
  const { frame, tall, slope } = shape;
  const plan = planOf(shape, px, ways);
  const h = Math.ceil((frame[3] - frame[1]) * px);
  const cell = plan.step * px;
  const s = seed % 983;
  const wide = (x: number): number => frame[0] + x / px;
  const high = (y: number): number => frame[3] - y / px;
  return {
    shape,
    plan,
    px,
    w: Math.ceil((frame[2] - frame[0]) * px),
    h,
    cell,
    s,
    hands: ways.map((way) => handOf(way, kind)),
    lasts: lastingOf(shape, plan, s),
    at: samplerOf(plan, cell, h - (plan.h - 1) * cell),
    wide,
    high,
    foot: (x, y) => (high(y) - slope * (wide(x) - 0.5)) / tall,
    thin: kind === "scud" ? 0.85 : 1,
  };
}

/** What a place of the cloud asks of a stroke there, before any light. */
interface Ground {
  /** The pale shade behind the crown of a head that stands before others, open here and closed there. */
  readonly valley: number;
  readonly hand: number;
  /** The quiet half tones inside the white. */
  readonly half: number;
  /** The height over the floor. */
  readonly foot: number;
  /** The shade that climbs between the heads. */
  readonly under: number;
  /** How far the floor's own shade covers this place, when it may climb to `most`. */
  readonly floorAt: (most: number) => number;
}

function groundAt(easel: Easel, x: number, y: number): Ground {
  const { at, plan, px, s, shape } = easel;
  const { tall } = shape;
  const X = easel.wide(x);
  const Y = easel.high(y);
  const foot = easel.foot(x, y);
  const e = 0.045 * tall * px;
  const near = at(plan.away, x, y);
  const behind =
    Math.max(
      near - at(plan.away, x, y + e),
      near - at(plan.away, x + e * 0.8, y + e * 0.8),
      near - at(plan.away, x - e * 0.8, y + e * 0.8),
    ) / tall;
  const f = 2.6 / tall;
  const broad = smooth(0.43, 0.55, fbm(X * f, Y * f * 1.35, s + 123, 4));
  const small = smooth(0.5, 0.6, fbm(X * f * 3.1 + 4, Y * f * 3.6, s + 151, 3));
  const sky = shape.skyline(X) / tall;
  const wave = fbm((X * 2.2) / tall, (Y * 1.2) / tall, s + 87, 3);
  return {
    valley:
      smooth(0.05, 0.16, behind) *
      smooth(0.34, 0.5, noise((X * 5) / tall, (Y * 5) / tall, s + 71)),
    hand: 0.17 * (fbm((X * 5) / tall, (Y * 6) / tall, s + 55, 4) - 0.5),
    half: clamp(
      broad * 0.85 - 0.7 * small * broad + 0.35 * small * (1 - broad),
    ),
    foot,
    under:
      smooth(0.035, 0.11, behind) *
      smooth(0.26, 0.4, noise((X * 4) / tall, (Y * 4) / tall, s + 71)),
    floorAt: (most): number => {
      const line = Math.min(most, 0.62 * sky) * (0.05 + 1.9 * wave);
      return smooth(line + 0.025, line - 0.025, foot);
    },
  };
}

/** How far the light of one direction reaches a place, as the painter sets it down. `sees` is how much sky the place sees. */
function toneFor(
  light: number,
  hand: Hand,
  ground: Ground,
  sees: number,
): number {
  const { valley, half, under } = ground;
  let tone =
    light * (1 - 0.4 * valley) +
    ground.hand -
    hand.floorShade * smooth(0.24, 0, ground.foot) -
    0.1 * half;
  tone = clamp(tone * hand.boost) ** hand.bite;
  // By day the shade is a second tone with an edge of its own: the floor lies in it from end to end, up to a line that rises and falls.
  if (hand.high > 0) {
    const l = light * hand.highBoost * (1 - 0.62 * under) + ground.hand;
    tone = lerp(
      tone,
      clamp(
        (0.39 + (l - 0.45) * 2) * (1 - 0.8 * ground.floorAt(0.44)) -
          0.15 * half,
      ),
      hand.high,
    );
  }
  tone += hand.fill * (1 - tone) * smooth(0.1, 0.6, sees);
  // The same second tone lies under an evening body that has the sun in its face. Without it the body is one flat rose.
  if (hand.faced > 0) {
    const shade = Math.max(0.92 * ground.floorAt(0.5), 0.7 * under);
    tone = clamp(tone * (1 - hand.faced * shade));
  }
  return tone;
}

/** Writes the values a stroke at a pixel carries into `out`. */
function valuesAt(easel: Easel, x: number, y: number, out: Float64Array): void {
  const { at, plan, hands } = easel;
  const ground = groundAt(easel, x, y);
  const sees = at(plan.open, x, y) * (1 - 0.45 * ground.valley) + ground.hand;
  out[LASTS] = at(easel.lasts, x, y);
  out[OPEN] = sees;
  for (const [n, light] of plan.lights.entries()) {
    out[n + FIRST_LIGHT] = toneFor(
      at(light, x, y),
      hands[n] as Hand,
      ground,
      sees,
    );
  }
}

/**
 * The character of the cloud's edge at a pixel, which changes along it: crisp at
 * 1, dry and ragged at 0 and lost at -1. Below, it is more often lost.
 */
function edgeAt(easel: Easel, x: number, y: number): number {
  const { shape, s } = easel;
  const f = 1.25 / shape.tall;
  const foot = easel.foot(x, y);
  return clamp(
    (fbm(easel.wide(x) * f + 31, easel.high(y) * f * 1.2 + 31, s + 207, 2) -
      0.46) *
      6.5 +
      0.6 -
      1.5 * smooth(0.4, 0, foot) +
      (shape.clean ? 0.45 * smooth(0.2, 0.5, foot) : 0),
    -1,
    1,
  );
}

/** Pixels between the places at which the coat is worked out. */
const COAT_STEP = 4;

/** How much the coat covers at a place of the plan's `cover`, where the edge has the character `edge`. */
function coatCover(cover: number, edge: number): number {
  const firm = smooth(-0.1, 0.5, edge);
  const found = smooth(-0.8, 0, edge);
  const from = lerp(lerp(0.3, 0.55, found), 0.46, firm);
  return smooth(from, from + lerp(lerp(0.65, 0.3, found), 0.14, firm), cover);
}

/**
 * Lays the whole body in one quiet coat, so no stroke has to hide the sky. Its
 * outline is one firm curve that dries out and is lost by turns.
 */
function layCoat(easel: Easel, sheet: Sheet): void {
  const { at, plan, w: W, h: H, thin } = easel;
  const values = sheet.channels - 1;
  const width = Math.ceil(W / COAT_STEP) + 2;
  const height = Math.ceil(H / COAT_STEP) + 2;
  const each = values + 1;
  const coat = new Float32Array(width * height * each);
  const here = new Float64Array(values);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const x = i * COAT_STEP;
      const y = j * COAT_STEP;
      const o = (j * width + i) * each;
      if (at(plan.cover, x, y) < 0.02) {
        coat[o] = 0.5;
        continue;
      }
      valuesAt(easel, x, y, here);
      for (let n = 0; n < values; n++) coat[o + n] = clamp(here[n] as number);
      coat[o + values] = edgeAt(easel, x, y);
    }
  }
  const row = width * each;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const cover = at(plan.cover, x, y);
      if (cover < 0.2) continue;
      const i = (x / COAT_STEP) | 0;
      const j = (y / COAT_STEP) | 0;
      const p = x / COAT_STEP - i;
      const q = y / COAT_STEP - j;
      const o = (j * width + i) * each;
      const between4 = (k: number): number =>
        ((coat[o + k] as number) * (1 - p) +
          (coat[o + each + k] as number) * p) *
          (1 - q) +
        ((coat[o + row + k] as number) * (1 - p) +
          (coat[o + row + each + k] as number) * p) *
          q;
      const k = coatCover(cover, between4(values)) * thin;
      if (k < 0.004) continue;
      const m = (y * W + x) * sheet.channels;
      sheet.paint[m] = k;
      for (let c = 0; c < values; c++) sheet.paint[m + 1 + c] = between4(c) * k;
    }
  }
}

/** How one stroke is made. */
interface Touch {
  readonly set: readonly Mark[];
  readonly cover: number;
  readonly size: number;
  /** Its length, as a multiple of its size. */
  readonly long: number;
  /** Whether it runs along a crisp edge. */
  readonly along: boolean;
}

/** Returns how a stroke at the cloud's edge is made, or null where none belongs. `cover` is the plan's at the stroke's middle. */
function edgeTouch(
  edge: number,
  cover: number,
  size: number,
  long: number,
  of: Brushes,
): Touch | null {
  if (edge > 0.25) {
    return cover < 0.45
      ? null
      : {
          set: of.wet,
          cover: 0.95,
          size: size * 0.75,
          long: long * 0.85,
          along: true,
        };
  }
  if (edge < -0.35) {
    return {
      set: of.pool,
      cover: 0.3 * cover,
      size,
      long: long * 1.2,
      along: false,
    };
  }
  return cover < 0.28
    ? null
    : { set: of.dry, cover: 0.85, size: size * 0.8, long, along: false };
}

/** Whether the light and the open sky hardly change within a stroke's reach. */
function isFlat(easel: Easel, x: number, y: number, size: number): boolean {
  const { at, plan } = easel;
  return [...plan.lights, plan.open].every((map) => {
    const here = at(map, x, y);
    return (
      Math.abs(at(map, x + size, y) - here) <= 0.06 &&
      Math.abs(at(map, x, y + size) - here) <= 0.06 &&
      Math.abs(at(map, x, y - size) - here) <= 0.06
    );
  });
}

/** The direction in which a stroke is pulled, and how far a hand strays from it: over the form where it turns, else almost level. */
function pullAt(
  easel: Easel,
  x: number,
  y: number,
  chance: number,
): readonly [number, number] {
  const { at, plan } = easel;
  const e = 5 * easel.cell;
  const gx =
    at(plan.cover, x + e, y) +
    at(plan.open, x + e, y) -
    at(plan.cover, x - e, y) -
    at(plan.open, x - e, y);
  const gy =
    at(plan.cover, x, y + e) +
    at(plan.open, x, y + e) -
    at(plan.cover, x, y - e) -
    at(plan.open, x, y - e);
  if (Math.hypot(gx, gy) > 0.06) return [Math.atan2(-gy, -gx), 1.3];
  return [chance < 0.5 ? 0.3 : Math.PI + 0.3, 1.7];
}

/** One going over of the cloud with strokes of about one size. */
interface Pass {
  readonly number: number;
  readonly size: number;
  /** How often its strokes would cover the sheet. */
  readonly share: number;
}

function passesOf(easel: Easel): readonly Pass[] {
  const big = clamp(easel.px * easel.shape.tall * 0.075, 5, 30);
  const passes: Pass[] = [
    { number: 0, size: big, share: 2.4 },
    { number: 1, size: Math.max(3.4, big * 0.55), share: 2.6 },
  ];
  if (big > 12) passes.push({ number: 2, size: big * 0.32, share: 1.8 });
  return passes;
}

/** What chance gives a stroke, drawn in this order. */
interface Chances {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly long: number;
  readonly wet: boolean;
  readonly which: number;
  readonly stray: number;
  readonly wide: number;
  readonly light: number;
  readonly keep: number;
}

const chancesOf = (d: Draw, w: number, h: number): Chances => ({
  x: d() * w,
  y: d() * h,
  size: lerp(0.7, 1.25, d()),
  long: lerp(1.2, 2, d()),
  wet: d() < 0.6,
  which: d(),
  stray: d(),
  wide: lerp(0.7, 1.1, d()),
  light: d(),
  keep: d(),
});

/** Decides how a stroke is made, or returns null where the pass has nothing to do. `inside` is the least cover within its reach. */
function touchAt(
  easel: Easel,
  pass: Pass,
  chances: Chances,
  cover: number,
  inside: number,
  of: Brushes,
): Touch | null {
  const { x, y } = chances;
  const size = pass.size * chances.size;
  if (pass.number === 0 && inside < 0.55) return null;
  if (inside < 0.72) {
    return edgeTouch(edgeAt(easel, x, y), cover, size, chances.long, of);
  }
  const quiet =
    pass.number > 0 && chances.keep > 0.25 && isFlat(easel, x, y, pass.size);
  if (quiet) return null;
  return {
    set: chances.wet ? of.wet : of.dry,
    cover: 0.86,
    size,
    long: chances.long,
    along: false,
  };
}

/** Loaded touches on the crowns take more light. */
function crownAt(easel: Easel, x: number, y: number): number {
  const { tall } = easel.shape;
  const n = noise(
    (easel.wide(x) * 3.2) / tall,
    (easel.high(y) * 3.2) / tall,
    easel.s + 31,
  );
  return n > 0.46 ? 0.1 : 0;
}

function layPass(
  easel: Easel,
  sheet: Sheet,
  seed: number,
  pass: Pass,
  of: Brushes,
): void {
  const { at, plan, w: W, h: H, thin } = easel;
  const { size } = pass;
  const values = sheet.channels - 1;
  const here = new Float64Array(values);
  const mark = new Float64Array(values);
  const count = Math.round(((W * H) / (size * size)) * pass.share);
  for (let i = 0; i < count; i++) {
    const chances = chancesOf(strokeDraws(seed + 11 + pass.number, i), W, H);
    const { x, y, light, keep, stray } = chances;
    const cover = at(plan.cover, x, y);
    if (cover < 0.14) continue;
    const inside = Math.min(
      cover,
      at(plan.cover, x + size, y),
      at(plan.cover, x - size, y),
      at(plan.cover, x, y + size),
      at(plan.cover, x, y - size),
    );
    const touch = touchAt(easel, pass, chances, cover, inside, of);
    if (touch === null) continue;
    valuesAt(easel, x, y, here);
    // One hand: a stroke is a little lighter or darker than the plan, the same from every side.
    const own = 0.07 * (light - 0.5);
    const crown = pass.number > 0 && inside < 0.8 ? crownAt(easel, x, y) : 0;
    mark[LASTS] = clamp((here[LASTS] as number) + 0.1 * (keep - 0.5));
    mark[OPEN] = clamp((here[OPEN] as number) + own + 0.05 * (light - 0.5));
    for (let n = FIRST_LIGHT; n < values; n++) {
      mark[n] = clamp((here[n] as number) + own + crown);
    }
    const [pull, strays] = pullAt(easel, x, y, stray);
    const angle = touch.along
      ? pull + Math.PI / 2 + (stray - 0.5) * 0.7
      : pull + (stray - 0.5) * strays;
    sheet.lay(
      touch.set[Math.floor(chances.which * touch.set.length)] as Mark,
      {
        x,
        y,
        angle,
        long: touch.size * touch.long,
        wide: touch.size * chances.wide,
      },
      mark,
      touch.cover * thin,
    );
  }
}

function paintBody(kind: BodyKind, order: Order, of: Brushes): Painted {
  const easel = easelOf(kind, order);
  const sheet = new Sheet(easel.w, easel.h, order.ways.length + FIRST_LIGHT);
  layCoat(easel, sheet);
  for (const pass of passesOf(easel)) {
    layPass(easel, sheet, order.seed, pass, of);
  }
  return { sheet, frame: easel.shape.frame };
}

const WISP_FRAME: Frame = [-0.1, -0.12, 1.1, 0.34];
const PULLS = 280;

/** Paints a high thin wisp: long pulls of an almost dry brush in two to four locks that part and thin out. */
function paintWisp({ seed, px, ways }: Order, of: Brushes): Painted {
  const d = strokeDraws(seed, 2);
  const sheet = new Sheet(
    Math.ceil(1.2 * px),
    Math.ceil(0.46 * px),
    ways.length + FIRST_LIGHT,
  );
  const rise = (d() - 0.5) * 0.4;
  const s = seed % 991;
  const locks = 2 + Math.floor(d() * 3);
  for (let k = 0; k < locks; k++) {
    const x0 = d() * 0.35;
    const y0 = between(d, 0.04, 0.2);
    const long = between(d, 0.4, 0.75);
    const thick = between(d, 0.015, 0.05);
    const bend = (d() - 0.5) * 0.35;
    const part = (d() - 0.5) * 0.5;
    for (let i = 0; i < PULLS; i++) {
      const q = strokeDraws(seed + 20 + k, i);
      const t = q() ** 0.8;
      const off = q() + q() - 1;
      const x = x0 + long * t;
      const y =
        y0 +
        rise * 0.25 * t +
        bend * 0.25 * t * t +
        off * thick * (0.4 + 1.8 * t);
      const full = noise(x * 5, y * 22, s) - 0.3;
      if (full <= 0 || x > 1.05) continue;
      const light = 0.75 + 0.2 * q();
      const lie = -(rise * 0.25 + bend * 0.5 * t + off * part * 0.35);
      const mark = of.dry[Math.floor(q() * of.dry.length)] as Mark;
      const stroke = {
        x: (x + 0.1) * px,
        y: (0.34 - y) * px,
        angle: lie + (q() - 0.5) * 0.1,
        long: px * between(q, 0.08, 0.26),
        wide: clamp(px * thick * between(q, 0.12, 0.4), 2.5, 10),
      };
      const lasts = clamp(0.5 + 0.7 * (full - 0.2) + 0.4 * (q() - 0.5));
      sheet.lay(
        mark,
        stroke,
        [lasts, 1, ...ways.map(() => light)],
        0.3 *
          clamp(full * 2.6) *
          Math.sin(Math.PI * clamp(t, 0.05, 0.95)) ** 0.8 *
          (1 - 0.5 * Math.abs(off)),
      );
    }
  }
  return { sheet, frame: WISP_FRAME };
}

/** Paints one cloud and cuts it out of its sheet. Returns null when no paint was laid. */
export function paintCloud(
  order: Order,
  of: Brushes = brushes(),
): Painting | null {
  const { sheet, frame } =
    order.kind === "wisp"
      ? paintWisp(order, of)
      : paintBody(order.kind, order, of);
  const cut = sheet.cut();
  if (cut === null) return null;
  const left = frame[0] + cut.x / order.px;
  const above = frame[3] - cut.y / order.px;
  const [cover, lasts, open, ...lights] = cut.planes as [
    Float32Array,
    Float32Array,
    Float32Array,
    ...Float32Array[],
  ];
  return {
    w: cut.w,
    h: cut.h,
    frame: [left, above - cut.h / order.px, left + cut.w / order.px, above],
    cover,
    lasts,
    open,
    lights,
  };
}
