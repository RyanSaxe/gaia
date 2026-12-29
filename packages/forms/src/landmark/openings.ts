// Doors and windows: the cut stones round them, the glass, the planks and the lamps.

import {
  type Vec3,
  clamp,
  drawsFrom,
  oneOf,
  scale,
  smooth,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, planeOf } from "../bodies.ts";
import type { Joiner } from "../home/joiner.ts";
import { allFacing } from "../home/sheets.ts";
import { frameAt, placeIn, wayIn, within } from "../home/space.ts";
import { SIDES } from "../home/volumes.ts";
import { R, SUN } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Surface } from "../surface.ts";
import type { Matrix4 } from "../three.ts";
import { wedgeOf } from "./courses.ts";
import { type Site, at5, seedOf } from "./site.ts";

/** How wide and high an opening is. */
export interface Gap {
  readonly w: number;
  readonly h: number;
  readonly isArched: boolean;
}

/** How high the straight sides of an opening go. */
const springOf = ({ w, h, isArched }: Gap): number =>
  isArched ? h - w / 2 : h;

/** Turned from the sun, so a room keeps the light painted into it. */
const dimmed = (surface: Surface, frame: Matrix4): Surface =>
  allFacing(surface, wayIn(frame.clone().invert(), ...scale(SUN, -1)));

/** An upright sheet that stands at the origin, with a value at each share of its width and height. */
function paneOf(
  { w, h, isArched }: Gap,
  tone: (x: number, y: number) => number,
): Surface {
  const plane = planeOf(w, h, 6, 18);
  const positions = Float32Array.from(plane.positions);
  const values = new Float32Array(plane.count);
  const spring = h - w / 2;
  for (let i = 0; i < plane.count; i++) {
    const [x, up] = plane.place(i);
    const y = up + h / 2;
    values[i] = tone(x / w, y / h);
    if (!isArched || y <= spring) continue;
    positions[i * 3] =
      x * Math.sqrt(Math.max(0, 1 - ((y - spring) / (w / 2)) ** 2));
  }
  return new Surface(positions, plane.normals, plane.index, values).shifted(
    0,
    h / 2,
    0,
  );
}

const grownBy = ({ w, h, isArched }: Gap, dw: number, dh: number): Gap => ({
  w: w + dw,
  h: h + dh,
  isArched,
});

/** The stones of an arch, one after another, for whoever sets them. */
function archOf(
  { w, h }: Gap,
  many: number,
  set: (
    isKey: boolean,
    stone: (long: number, off: number, deep: number, z: number) => Surface,
  ) => void,
): void {
  const spring = h - w / 2;
  for (let i = 0; i < many; i++) {
    const a = ((i + 0.5) / many) * Math.PI;
    set(i === (many - 1) / 2, (long, off, deep, z) => {
      const d = w / 2 + long / 2 - off;
      return wedgeOf(long, w / 2, many, deep)
        .turnedZ(a)
        .shifted(Math.cos(a) * d, spring + Math.sin(a) * d, z);
    });
  }
}

interface Jambs {
  /** How many stones stand on each side, and how long every other one is. */
  readonly n: number;
  readonly long: readonly [number, number];
  /** How far they reach over the edge of the opening. */
  readonly over: number;
  readonly deep: number;
  readonly z: number;
  readonly row: number;
  readonly gone: number;
  readonly value: () => number;
}

/** The stones up both sides of an opening, long and short by turns. */
function jambs(joiner: Joiner, gap: Gap, draw: Draw, how: Jambs): void {
  const { n, over, deep, z, row, gone, value } = how;
  const [short, broad] = how.long;
  const spring = springOf(gap);
  for (const s of SIDES) {
    for (let i = 0; i < n; i++) {
      const long = i % 2 > 0 ? broad : short;
      if (draw() <= gone) continue;
      const at: Vec3 = [
        s * (gap.w / 2 + long / 2 - over),
        ((i + 0.5) / n) * spring,
        z,
      ];
      joiner.box(at, [long, spring / n - 0.012, deep], row, value());
    }
  }
}

interface Surround {
  readonly wide: number;
  /** How far it stands out. */
  readonly out?: number;
  readonly hasSill?: boolean;
  readonly row?: number | undefined;
  readonly tone?: number;
}

const DEEP = 0.3;

/** Cut stones round an opening: jambs, an arch of wedges or a lintel, and a sill. */
function surround(
  site: Site,
  frame: Matrix4,
  gap: Gap,
  draw: Draw,
  asked: Surround,
): void {
  const { wide, out = 0.07, hasSill = true, tone = 0 } = asked;
  const { row = site.hue.trim } = asked;
  const { w, h, isArched } = gap;
  const joiner = site.joiner(frame);
  const gone = site.decay * 0.12;
  const value = (): number => tone + wobble(draw, 0.09);
  const z = out - DEEP / 2;
  jambs(joiner, gap, draw, {
    n: Math.max(2, Math.round(springOf(gap) / 0.34)),
    long: [wide * 0.95, wide * 1.25],
    over: 0.02,
    deep: DEEP,
    z,
    row,
    gone,
    value,
  });
  if (isArched) {
    const many = Math.max(5, Math.round((w * 1.9) / 0.26) | 1);
    archOf(gap, many, (isKey, stone) => {
      if (draw() < gone) return;
      const long = wide * (isKey ? 1.4 : 1.1);
      const body = stone(
        long,
        0.02,
        DEEP + (isKey ? 0.04 : 0),
        z + (isKey ? 0.02 : 0),
      );
      joiner.add(body, row, value() + (isKey ? 0.03 : 0));
    });
  } else {
    const size: Vec3 = [w + wide * 2.5, wide * 1.15, DEEP];
    joiner.box([0, h + wide * 0.55, z + 0.01], size, row, value());
  }
  if (!hasSill) return;
  const size: Vec3 = [w + wide * 2.1, 0.12, DEEP + 0.08];
  joiner.box([0, -0.06, z + 0.06], size, row, value() + 0.03);
}

interface Archway {
  readonly wide?: number;
  readonly out?: number;
  readonly deep?: number;
  /** The share of its stones that have fallen. */
  readonly gone?: number;
  readonly hasJambs?: boolean;
}

/** Dressed stone round an opening with nothing in it: the windows of a ruin, and the arches of bridges. */
export function archway(
  site: Site,
  frame: Matrix4,
  gap: Gap,
  draw: Draw,
  asked: Archway = {},
): void {
  const { w, h, isArched } = gap;
  const { wide = clamp(w * 0.2, 0.13, 0.5), out = 0.06, deep = 0.34 } = asked;
  const { gone = site.decay * 0.16, hasJambs = true } = asked;
  const { trim } = site.hue;
  const joiner = site.joiner(frame);
  const value = (): number => -0.03 + wobble(draw, 0.1);
  const z = out - deep / 2;
  if (hasJambs) {
    jambs(joiner, gap, draw, {
      n: Math.max(1, Math.round(springOf(gap) / 0.42)),
      long: [wide * 0.95, wide * 1.3],
      over: 0.03,
      deep,
      z,
      row: trim,
      gone,
      value,
    });
  }
  if (!isArched) {
    const size: Vec3 = [w + wide * 2.4, wide * 1.2, deep];
    joiner.box([0, h + wide * 0.5, z], size, trim, value());
    return;
  }
  const step = Math.max(0.24, wide * 0.8);
  archOf(
    gap,
    Math.max(5, Math.round((w * 1.75) / step) | 1),
    (isKey, stone) => {
      if (draw() < gone * 0.7) return;
      const body = stone(
        wide * (isKey ? 1.3 : 1.05),
        0.03,
        deep,
        z + (isKey ? 0.03 : 0),
      );
      joiner.add(body, trim, value() + (isKey ? 0.03 : 0));
    },
  );
}

interface Glazing {
  /** How far back in the wall the glass stands. */
  readonly deep?: number;
  /** Whether a lamp may be on inside. */
  readonly isLit?: boolean;
  readonly hasBox?: boolean;
  /** The ramp of its shutters, if it has any. */
  readonly shutter?: number | undefined;
  readonly hasHood?: boolean;
  /** Whether cut stones lie round it. */
  readonly hasStone?: boolean;
  readonly row?: number | undefined;
}

class Window {
  readonly #site: Site;
  readonly #gap: Gap;
  readonly #how: Glazing;
  readonly #draw: Draw;
  readonly #frame: Matrix4;
  /** Builds where the glass is. */
  readonly #inner: Joiner;
  readonly #glass: Matrix4;
  readonly #spring: number;

  constructor(site: Site, frame: Matrix4, gap: Gap, draw: Draw, how: Glazing) {
    this.#site = site;
    this.#gap = gap;
    this.#how = how;
    this.#frame = frame;
    this.#draw = drawsFrom(seedOf(draw));
    this.#glass = within(frame, frameAt(0, 0, -(how.deep ?? 0.2), 0));
    this.#inner = site.joiner(this.#glass);
    this.#spring = springOf(gap);
  }

  build(): void {
    const site = this.#site;
    const { w, h } = this.#gap;
    const { row, hasStone = true } = this.#how;
    const draw = this.#draw;
    const isDead = site.isRuined || (site.isFailing && draw() < 0.55);
    const isLit = this.#isLit(isDead);
    if (hasStone) {
      const wide = clamp(w * 0.24, 0.1, 0.26);
      surround(site, this.#frame, this.#gap, draw, { row, wide });
    }
    // Where fewer people live some rooms are shut up.
    if (site.care === 2 && w > 0.42 && h < 2 && draw() < 0.26) {
      this.#shutUp();
      return;
    }
    if (isDead) this.#dead();
    else {
      this.#pane(isLit);
      this.#curtains();
      this.#bars();
    }
    this.#shutters();
    this.#extras();
  }

  /** The hood over it and the box of flowers under it. */
  #extras(): void {
    const site = this.#site;
    const { w, h } = this.#gap;
    const { row = site.hue.trim, hasHood, hasBox } = this.#how;
    if (hasHood === true && !site.isRuined) {
      const size: Vec3 = [w + 0.7, 0.09, 0.42];
      site.joiner(this.#frame).box([0, h + 0.3, 0.18], size, row, 0.02);
    }
    if (hasBox === true && site.isTended) {
      flowerBox(site, this.#frame, w, this.#draw);
    }
  }

  #isLit(isDead: boolean): boolean {
    const share = at5([0, 0, 0.45, 0.9, 1], this.#site.care);
    return (
      this.#how.isLit === true &&
      this.#draw() < share &&
      !isDead &&
      this.#gap.w > 0.42 &&
      this.#site.takeLamp()
    );
  }

  /** A leaf of planks over the whole of it. */
  #shutUp(): void {
    const { w, h, isArched } = this.#gap;
    const spring = this.#spring;
    const draw = this.#draw;
    const row = oneOf([R.blue, R.canna, R.timber], draw);
    const joiner = this.#site.joiner(
      within(this.#glass, frameAt(0, 0, 0.07, 0)),
    );
    const leaf = paneOf(
      grownBy(this.#gap, 0.04, 0),
      (_, y) => -0.06 + 0.07 * y,
    );
    joiner.add(leaf, row);
    for (const i of [1, 2, 4, 5]) {
      const at: Vec3 = [(i / 6 - 0.5) * w, spring / 2, 0.012];
      joiner.box(at, [0.014, spring * 0.98, 0.012], row, -0.2);
    }
    joiner.box(
      [0, spring / 2 + (isArched ? w * 0.2 : 0), 0.01],
      [0.026, isArched ? spring + w * 0.4 : h, 0.02],
      R.dark,
      0,
    );
    for (const y of [0.18, 0.78]) {
      const size: Vec3 = [w * 0.9, 0.06, 0.03];
      joiner.box([0, spring * y, 0.03], size, row, 0.06, wobble(draw, 0.05));
    }
  }

  /** A dark hole, sometimes with a board or two nailed across. */
  #dead(): void {
    const { w, h } = this.#gap;
    const draw = this.#draw;
    const dark = paneOf(
      grownBy(this.#gap, 0.08, 0.04),
      (x, y) => 0.12 * y + 0.14 * x,
    );
    this.#inner.add(dimmed(dark, this.#glass), R.slate);
    if (draw() >= 0.5) return;
    for (let i = 0; i < 2; i++) {
      const at: Vec3 = [
        wobble(draw, w) * 0.4,
        h * (0.25 + 0.45 * i) + draw() * 0.1,
        0.05,
      ];
      const size: Vec3 = [w * 1.1, 0.09, 0.03];
      this.#inner.box(at, size, R.timber, 0.06, wobble(draw, 0.5));
    }
  }

  #pane(isLit: boolean): void {
    const whole = grownBy(this.#gap, 0.08, 0.04);
    if (isLit) {
      const glow = paneOf(
        whole,
        (x, y) =>
          -0.16 +
          0.5 *
            Math.exp(-(((x - 0.12) / 0.26) ** 2) - ((y - 0.3) / 0.24) ** 2) -
          0.08 * smooth(0.5, 1, y),
      );
      this.#inner.add(dimmed(glow, this.#glass), R.lamp);
      return;
    }
    const sky = 0.16 + 0.2 * this.#draw();
    const glass = paneOf(
      whole,
      (x, y) =>
        -0.3 +
        sky * smooth(0.2, 1.1, y + x * 0.5) +
        0.14 * smooth(0.1, 0, Math.abs(y - 0.62 + x * 0.7) - 0.05),
    );
    this.#inner.add(glass, R.glass);
  }

  /** Curtains are drawn back to the sides and tied at the waist, so they hang wider above and below it. */
  #curtains(): void {
    const { w } = this.#gap;
    const spring = this.#spring;
    if (w <= 0.42 || this.#site.care <= 1 || this.#draw() >= 0.7) return;
    for (const s of SIDES) {
      const cloth = paneOf(
        { w: w * 0.26, h: spring * 0.96, isArched: false },
        (x, y) => -0.16 + 0.1 * y + 0.07 * Math.sin(x * 14),
      );
      const positions = Float32Array.from(cloth.positions);
      for (let i = 0; i < cloth.count; i++) {
        const [x, y] = cloth.place(i);
        const waist = 0.62 + 0.55 * Math.abs(y / spring - 0.42);
        positions[i * 3] = s * (w * 0.5 - (0.13 + (s * x) / w) * w * waist);
      }
      const { normals, index, tone } = cloth;
      const tied = new Surface(positions, normals, index, tone).withFlex(
        ([, py]) => {
          const down = clamp(1 - py / (spring * 0.96));
          return down < 0.05 ? 0 : 0.12 * down ** 1.4;
        },
      );
      this.#inner.add(tied.shifted(0, 0.02, 0.012), R.cream);
    }
  }

  #bars(): void {
    const { w, h, isArched } = this.#gap;
    const joiner = this.#inner;
    const spring = this.#spring;
    if (w <= 0.42) {
      joiner.box([0, h / 2, 0.03], [0.025, h * 0.94, 0.03], R.white, -0.16);
      return;
    }
    for (const s of SIDES) {
      const at: Vec3 = [s * (w / 2 - 0.02), spring / 2, 0.04];
      joiner.box(at, [0.06, spring, 0.06], R.white, -0.06);
    }
    joiner.box(
      [0, spring / 2 + (isArched ? w * 0.22 : 0), 0.04],
      [0.035, isArched ? spring + w * 0.42 : h, 0.04],
      R.white,
      -0.08,
    );
    const n = Math.max(1, Math.round(spring / 0.42));
    for (let i = 0; i <= n; i++) {
      const y = clamp((spring * i) / n, 0.03, h - 0.03);
      const high = i === 0 || i === n ? 0.05 : 0.028;
      joiner.box([0, y, 0.04], [w, high, 0.04], R.white, -0.08);
    }
  }

  #shutters(): void {
    const { shutter } = this.#how;
    const { decay, isRuined } = this.#site;
    if (shutter === undefined || isRuined) return;
    const joiner = this.#site.joiner(this.#frame);
    const draw = this.#draw;
    const { w } = this.#gap;
    const spring = this.#spring;
    for (const s of SIDES) {
      if (draw() < decay * 0.6) continue;
      const sag = wobble(draw, decay) * 0.4;
      const x = s * (w * 0.76 + 0.16);
      const leaf: Vec3 = [w * 0.48, spring, 0.05];
      joiner.box([x, spring / 2, 0.09], leaf, shutter, -0.02, sag);
      for (let k = 0; k < 5; k++) {
        const at: Vec3 = [x, spring * (0.12 + 0.19 * k), 0.12];
        joiner.box(at, [w * 0.38, 0.03, 0.02], shutter, 0.07, sag);
      }
    }
  }
}

export const glaze = (
  site: Site,
  frame: Matrix4,
  gap: Gap,
  draw: Draw,
  how: Glazing = {},
): void => new Window(site, frame, gap, draw, how).build();

function flowerBox(site: Site, frame: Matrix4, w: number, draw: Draw): void {
  const { leaves, bloom } = site.paint.bags;
  const row = oneOf([R.coral, R.rose, R.daisy, R.coral], draw);
  const n = wayIn(frame, -0.2, 0.7, 0.6);
  const size: Vec3 = [w + 0.14, 0.17, 0.22];
  site.joiner(frame).box([0, -0.12, 0.24], size, R.timber, 0.05);
  for (let i = 0; i < 190; i++) {
    const isFlower = i > 120;
    const p = placeIn(
      frame,
      wobble(draw, w + 0.2),
      (isFlower ? 0.02 : -0.16) + 0.2 * draw(),
      0.24 + 0.2 * (draw() - 0.3),
    );
    const dir: Vec3 = [draw() - 0.5, draw() - 0.5, 0];
    const lies = { p, n, dir, face: 0.8, flex: 0.006 };
    if (isFlower) {
      bloom.add({
        ...lies,
        w: 0.036,
        h: 0.032,
        mark: MARK.petal,
        row: draw() < 0.8 ? row : R.daisy,
        tone: wobble(draw, 0.16),
        seed: draw(),
      });
      continue;
    }
    leaves.add({
      ...lies,
      w: 0.055,
      h: 0.045,
      mark: MARK.birch,
      row: R.leaf,
      tone: -0.1 + wobble(draw, 0.16),
      seed: draw(),
    });
  }
}

/** A blind arch: a shallow recess in the wall with a smaller window at its heart. */
export function niche(
  site: Site,
  frame: Matrix4,
  gap: Gap,
  draw: Draw,
  isLit: boolean,
): void {
  const own = drawsFrom(seedOf(draw));
  const { step, main, tone } = site.hue;
  surround(site, frame, gap, own, { wide: 0.26, tone: step - 0.02 });
  const back = paneOf(
    { w: gap.w + 0.1, h: gap.h + 0.05, isArched: true },
    (_, y) => -0.05 + 0.05 * y,
  );
  const deep = within(frame, frameAt(0, 0, -0.42, 0));
  site.joiner(deep).add(back, main, tone - 0.02);
  if (site.isRuined) return;
  const w = gap.w * 0.44;
  const small = { w, h: Math.min(gap.h * 0.6, w * 2.3), isArched: true };
  const hasBox = draw() < 0.4;
  const heart = within(frame, frameAt(0, gap.h * 0.2, -0.28, 0));
  glaze(site, heart, small, draw, { deep: 0.02, isLit, hasBox });
}

interface Doorway {
  /** How far back in the wall the door hangs. */
  readonly deep?: number;
  readonly row?: number;
  readonly hasLamps?: boolean;
  /** The radius of the wall it is in, if that is round. */
  readonly radius?: number;
}

const DOORS = [R.blue, R.clay, R.canna, R.timber] as const;

/** A plank door under its arch, or the dark way in where the door has gone. */
export function door(
  site: Site,
  frame: Matrix4,
  gap: Gap,
  draw: Draw,
  { deep = 0.28, row = oneOf<number>(DOORS, draw), ...how }: Doorway = {},
): void {
  const { hasLamps = true, radius } = how;
  const own = drawsFrom(seedOf(draw));
  surround(site, frame, gap, own, {
    wide: clamp(gap.w * 0.2, 0.2, 0.42),
    out: 0.1,
    hasSill: false,
    tone: 0.02,
  });
  const inner = within(frame, frameAt(0, 0, -deep, 0));
  if (site.isFailing) {
    const dark = paneOf(
      grownBy(gap, 0.1, 0.05),
      (x, y) => 0.02 + 0.2 * smooth(0.7, 0, y) + 0.12 * x,
    );
    site.joiner(inner).add(dimmed(dark, inner), R.bark);
  } else if (!site.isRuined) planks(site, inner, gap, own, row);
  if (hasLamps) lamps(site, frame, gap, radius);
}

/** A lantern on either side of a door. */
function lamps(
  site: Site,
  frame: Matrix4,
  { w, h }: Gap,
  radius: number | undefined,
): void {
  if (site.care > 1) {
    // The light at the door falls on the steps and the first grass before them.
    const at = placeIn(frame, 0, 1.2, 2.5);
    site.lamps.push({ at, reach: 7 + 0.5 * site.rank });
  }
  const x = w / 2 + 0.52;
  for (const s of SIDES) {
    let beside = frameAt(s * x, h * 0.72, 0.05, 0);
    if (radius !== undefined) {
      // On a round wall the lamps follow the wall back.
      const a = Math.min(1.1, x / radius);
      const back = Math.cos(a) * radius - radius + 0.02;
      beside = frameAt(s * Math.sin(a) * radius, h * 0.72, back, s * a);
    }
    lantern(site, within(frame, beside), false);
  }
}

function planks(
  site: Site,
  frame: Matrix4,
  gap: Gap,
  draw: Draw,
  row: number,
): void {
  const { w, h, isArched } = gap;
  const joiner = site.joiner(frame);
  const spring = springOf(gap);
  const n = Math.max(4, Math.round(w / 0.2));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w;
    const round = Math.sqrt(Math.max(0, (w / 2) ** 2 - x * x));
    const top = isArched ? h - w / 2 + round : h;
    if (i > 0) {
      const at: Vec3 = [x - w / n / 2, top * 0.49, 0.036];
      joiner.box(at, [0.014, top * 0.97, 0.01], row, -0.2);
    }
    const size: Vec3 = [w / n - 0.004, spring, 0.066];
    joiner.box([x, spring / 2, 0], size, row, 0.03 + wobble(draw, 0.04));
  }
  // Each plank stops short of the curve, and one leaf the shape of the arch lies behind them all.
  const leaf = paneOf(grownBy(gap, 0.06, 0), () => 0.03);
  joiner.add(leaf.shifted(0, 0, 0.034), row);
  const iron = h - (isArched ? w * 0.4 : 0);
  for (const y of [0.2, 0.62]) {
    const at: Vec3 = [-w * 0.05, iron * y + 0.1, 0.05];
    joiner.box(at, [w * 0.84, 0.085, 0.03], R.dark, 0.05);
  }
  joiner.box([w * 0.36, h * 0.45, 0.07], [0.07, 0.07, 0.07], R.gold, -0.1);
  const g = Math.min(0.42, w * 0.34);
  // The frame of the light is no plank: grain would lie over the glass in it.
  const around = boxOf(g + 0.1, g + 0.1, 0.05).shifted(0, h * 0.68, 0.04);
  joiner.add(around, R.timber, 0.1);
  const light = paneOf(
    { w: g, h: g, isArched: false },
    (x, y) =>
      0.02 +
      0.3 * Math.exp(-(((x - 0.1) / 0.36) ** 2) - ((y - 0.35) / 0.36) ** 2),
  ).shifted(0, h * 0.68 - g / 2, 0.072);
  joiner.add(dimmed(light, frame), R.lamp);
  joiner.box([0, h * 0.68, 0.08], [0.03, g, 0.01], R.timber, 0);
}

/** A lantern on an iron arm. `hasPool` says whether it lights the ground by itself. */
export function lantern(site: Site, frame: Matrix4, hasPool = true): void {
  if (site.isRuined) return;
  const joiner = site.joiner(frame);
  joiner.box([0, 0.12, 0], [0.09, 0.36, 0.05], R.dark, 0.08);
  joiner.box([0, 0.26, 0.14], [0.04, 0.04, 0.34], R.dark, 0.08);
  joiner.box([0, 0.22, 0.28], [0.03, 0.1, 0.03], R.dark, 0.08);
  joiner.box([0, 0.17, 0.28], [0.2, 0.05, 0.2], R.dark, 0.08);
  joiner.box([0, -0.14, 0.28], [0.16, 0.04, 0.16], R.dark, 0.06);
  const glass = dimmed(boxOf(0.13, 0.27, 0.13), frame).shifted(0, 0.01, 0.28);
  joiner.add(glass, R.lamp, site.isFailing ? -0.05 : 0.34);
  if (hasPool && !site.isFailing) {
    site.lamps.push({ at: placeIn(frame, 0, 0, 0.3), reach: 5 });
  }
}

/** A lantern suspended straight from a vertical cord, with a bail ring instead of a wall arm. */
export function hangingLantern(
  site: Site,
  at: Vec3,
  turn: number,
  hasPool = true,
): void {
  if (site.isRuined) return;
  const frame = frameAt(...at, turn);
  const joiner = site.joiner(frame);
  joiner.box([0, 0.22, 0], [0.045, 0.1, 0.045], R.dark, 0.08);
  joiner.box([0, 0.17, 0], [0.22, 0.055, 0.22], R.dark, 0.08);
  joiner.box([0, -0.14, 0], [0.17, 0.045, 0.17], R.dark, 0.06);
  for (const sx of [-0.075, 0.075]) {
    for (const sz of [-0.075, 0.075]) {
      joiner.box([sx, 0.015, sz], [0.02, 0.28, 0.02], R.dark, 0.06);
    }
  }
  const glass = dimmed(boxOf(0.13, 0.27, 0.13), frame).shifted(0, 0.01, 0);
  joiner.add(glass, R.lamp, site.isFailing ? -0.05 : 0.34);
  if (hasPool && !site.isFailing) {
    site.lamps.push({ at, reach: 5 });
  }
}
