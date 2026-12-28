// Long walls carried on arches, that aqueducts and bridges are made of: both faces,
// the soffits of the arches and the inner sides of their piers.

import {
  type Vec3,
  along,
  clamp,
  drawsFrom,
  fbm,
  lerp,
  smooth,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { frameAt, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { MARK } from "../paint/marks.ts";
import { type Bedded, garden } from "./beds.ts";
import { skirt } from "./foot.ts";
import { archway } from "./openings.ts";
import { type Face, type Field, type Top, flatOf } from "./sheet.ts";
import { type Site, at5 } from "./site.ts";
import { Quarry } from "./stones.ts";
import { type Wall, raise } from "./walls.ts";

/** An arch of a span: its middle, how wide it is and how high its crown. One that stands on another has a foot of its own. */
export interface Arch {
  readonly x: number;
  readonly w: number;
  readonly h: number;
  readonly v?: number;
}

/** How high the crown of an arch is at a place, if it reaches so far. */
export function crownAt({ x, w, h }: Arch, at: number): number | undefined {
  const d = Math.abs(at - x);
  const r = w / 2;
  return d < r ? h - r + Math.sqrt(r * r - d * d) : undefined;
}

interface Spanned {
  readonly wide: number;
  readonly high: number;
  readonly deep: number;
  readonly arches: readonly Arch[];
  readonly seed: number;
  /** How high it was built along its length, where that isn't level, and how high it still is. */
  readonly top?: Top;
  readonly broken?: Top | undefined;
  readonly per: number;
  readonly leaf: number;
  readonly ledges: readonly number[];
  readonly taken?: Field | undefined;
}

/** An upright face across the wall that is laid in courses: where it lies along the wall, the way it looks, and its stones from foot to top. */
interface Laid {
  readonly x: number;
  readonly out: Side;
  readonly face: Face;
  /** Where the wall is asked for its value. */
  readonly t: number;
  /** What sets the companies of its stones apart from those of other faces. */
  readonly own: number;
  readonly from: number;
  readonly to: number;
}

const COURSE = 0.4;
/** How far down the piers go. */
const DEEP = -4;

class Span {
  readonly #site: Site;
  readonly #how: Spanned;
  readonly #draw: Draw;
  readonly #wall: Wall;

  constructor(site: Site, how: Spanned) {
    this.#site = site;
    this.#how = how;
    this.#wall = this.#raised();
    this.#draw = drawsFrom(how.seed + 3);
  }

  #raised(): Wall {
    const site = this.#site;
    const { wide, high, deep, arches, seed, broken } = this.#how;
    const {
      per,
      leaf,
      ledges,
      taken,
      top = (): number => high + 1,
    } = this.#how;
    const front = frameAt(0, 0, deep / 2, 0);
    const hasUpper = arches.some(({ v }) => v !== undefined && v > 0);
    return raise(site, flatOf(front, wide, -3.5, high, seed), seed, {
      openings: arches.map(({ x, w, h, v = DEEP }) => ({
        t: x / wide + 0.5,
        v,
        w,
        h: h - v,
        isArched: true,
        kind: "bare",
      })),
      top: broken ?? top,
      hasEnds: true,
      taken,
      isClean: broken === undefined,
      thick: deep,
      hasInside: true,
      isTwin: true,
      from: "both",
      ivy: at5([0.52, 0.52, 0.46, 0.36, 0.5], site.care),
      ledges,
      per,
      leaf,
      course: COURSE,
      long: 0.78,
      cell: hasUpper ? 0.22 : 0.36,
      grass: 0.22,
    });
  }

  /** The value of the wall at a place along it. */
  #tone(t: number, y: number): number {
    return this.#wall.shade(t, y)[0];
  }

  build(): Wall {
    for (const arch of this.#how.arches) {
      if (this.#stands(arch)) this.#arch(arch);
    }
    for (const e of SIDES) this.#end(e);
    return this.#wall;
  }

  #stands({ x, w, h }: Arch): boolean {
    const { broken, wide } = this.#how;
    if (broken === undefined) return true;
    const t = x / wide + 0.5;
    const low = Math.min(
      broken(t - (0.4 * w) / wide),
      broken(t),
      broken(t + (0.4 * w) / wide),
    );
    return low >= h + 0.3;
  }

  #arch(arch: Arch): void {
    const site = this.#site;
    const { deep } = this.#how;
    const { x, w, h, v = DEEP } = arch;
    const front = frameAt(0, 0, deep / 2, 0);
    const back = frameAt(0, 0, -deep / 2, Math.PI);
    for (const [frame, at] of [
      [front, x],
      [back, -x],
    ] as const) {
      const gap = { w, h: h - v, isArched: true };
      archway(site, within(frame, frameAt(at, v, 0, 0)), gap, this.#draw, {
        hasJambs: false,
        wide: clamp(w * 0.13, 0.26, 0.6),
        deep: 0.5,
        out: 0.08,
        gone: site.decay * 0.08,
      });
    }
    const laid = new Quarry();
    for (const e of SIDES) this.#pier(arch, e, laid);
    this.#vault(arch, laid);
    laid.lay(site);
    this.#strokes(arch);
  }

  /** How many stones of an inner face show, which comes and goes in companies. */
  #company(own: number, x: number, y: number): number {
    const n = fbm(x / 1.4 + this.#how.seed, y / 1.2 + own, 2);
    return smooth(0.46, 0.6, n);
  }

  /** The inner face of a pier, laid in courses like the rest. */
  #pier(arch: Arch, e: Side, laid: Quarry): void {
    const site = this.#site;
    const { wide, deep, seed, broken } = this.#how;
    const { x, w, h, v = DEEP } = arch;
    const face: Face = {
      isClosed: false,
      long: () => deep,
      at: (t, y) => [x + (e * w) / 2 - e * 0.02, y, (t - 0.5) * deep],
      normal: () => [-e, 0, 0],
    };
    if (v < 0) {
      const beside = (x + (e * w) / 2 + e * 0.2) / wide + 0.5;
      const field =
        broken && ((_: number, y: number): number => broken(beside) - y);
      skirt(site, face, seed + e + Math.round(x * 9), { field });
    }
    const at = x + (e * w) / 2;
    const t = x / wide + 0.5 + (e * w) / 2 / wide;
    const [from, to] = [Math.max(0.1, v), h - w / 2];
    const out = e > 0 ? -1 : 1;
    this.#courses({ x: at, out, face, t, own: x, from, to }, this.#draw, laid);
  }

  /** The face at an end of the wall, as far up as it still stands. */
  #end(e: Side): void {
    const { wide, high, deep, seed, broken, top } = this.#how;
    const x = (e * wide) / 2;
    const face: Face = {
      isClosed: false,
      long: () => deep,
      at: (t, y) => [x + e * 0.02, y, (t - 0.5) * deep],
      normal: () => [e, 0, 0],
    };
    const t = e > 0 ? 1 : 0;
    const stands = Math.min(high, (broken ?? top)?.(t) ?? high);
    const laid = new Quarry();
    const courses = { x, out: e, face, t, own: x, from: 0.1 };
    const draw = drawsFrom(seed + 11 + e);
    this.#courses({ ...courses, to: stands - COURSE }, draw, laid);
    laid.lay(this.#site);
  }

  #courses(asked: Laid, draw: Draw, laid: Quarry): void {
    const { x, out, face, t, own, from: foot, to: top } = asked;
    const { deep } = this.#how;
    for (let y = foot; y < top; y += COURSE) {
      for (let z = -deep / 2 + 0.1 - draw() * 0.5; z < deep / 2 - 0.15;) {
        const long = 0.4 + 0.5 * draw();
        const to = Math.min(deep / 2 - 0.06, z + long);
        const from = Math.max(-deep / 2 + 0.06, z);
        z += long;
        if (draw() < 0.3 || to - from < 0.12) continue;
        const tone = this.#tone(t, y) + 0.02 + wobble(draw, 0.05);
        const isShown = to - from > 0.2 && draw() < this.#company(own, from, y);
        if (isShown) {
          laid.dress(face, draw, {
            from: from / deep + 0.5,
            to: to / deep + 0.5,
            v: y + COURSE / 2,
            high: COURSE,
            out: 0,
            row: this.#site.hue.main,
            tone,
          });
        }
        const at = [x + out * 0.03, y + COURSE / 2] as const;
        this.#joints(at, [from, to], out, tone, draw);
      }
    }
  }

  /** The joints beside a stone of a pier and beneath it. */
  #joints(
    [x, y]: readonly [number, number],
    [from, to]: readonly [number, number],
    out: Side,
    tone: number,
    draw: Draw,
  ): void {
    const { hue, paint } = this.#site;
    const line = {
      n: [out, 0, 0],
      h: 0.013,
      mark: MARK.streak,
      row: hue.main,
      face: 0,
      lift: 0.012,
    } as const;
    if (draw() < 0.3) {
      paint.bags.solids.add({
        ...line,
        p: [x, y, to],
        dir: UP,
        w: COURSE * 0.44,
        tone: tone - 0.07,
        seed: draw(),
      });
    }
    if (draw() >= 0.75) return;
    paint.bags.solids.add({
      ...line,
      p: [x, y - COURSE / 2, (from + to) / 2],
      dir: [0, 0, 1],
      w: (to - from) * 0.5,
      tone: tone - 0.085,
      seed: draw(),
    });
  }

  /** The soffit: courses that run from face to face, curving over the way. */
  #vault(arch: Arch, laid: Quarry): void {
    const { wide, deep } = this.#how;
    const { x, w, h } = arch;
    const spring = h - w / 2;
    const draw = this.#draw;
    const vault: Face = {
      isClosed: false,
      long: () => deep,
      at: (t, u) => [
        x - Math.cos(u / (w / 2)) * (w / 2 - 0.02),
        spring + Math.sin(u / (w / 2)) * (w / 2 - 0.02),
        (t - 0.5) * deep,
      ],
      normal: (_, u) => [Math.cos(u / (w / 2)), -Math.sin(u / (w / 2)), 0],
    };
    const round = (Math.PI * w) / 2;
    const n = Math.max(4, Math.round(round / 0.36));
    for (let i = 0; i < n; i++) {
      for (let z = -draw() * 0.5; z < deep - 0.2;) {
        const long = 0.45 + 0.6 * draw();
        const from = Math.max(0.05, z);
        const to = Math.min(deep - 0.05, z + long);
        const u = ((i + 0.5) / n) * round;
        const g = u / (w / 2);
        z += long;
        if (to - from < 0.2) continue;
        if (draw() > 0.85 * this.#company(arch.x, from, u)) continue;
        const t = x / wide + 0.5 - (Math.cos(g) * w) / 2 / wide;
        const tone = this.#tone(t, spring + (Math.sin(g) * w) / 2);
        laid.dress(vault, draw, {
          from: from / deep,
          to: to / deep,
          v: u,
          high: round / n,
          out: 0,
          row: this.#site.hue.main,
          tone: tone + wobble(draw, 0.05),
        });
      }
    }
  }

  /** The lines of its joints, from face to face. */
  #strokes({ x, w, h }: Arch): void {
    const { wide, deep } = this.#how;
    const draw = this.#draw;
    const { hue, paint } = this.#site;
    for (let i = 0; i < w * deep * 5; i++) {
      const g = draw() * Math.PI;
      const n: Vec3 = [-Math.cos(g), -Math.sin(g), 0];
      const y = h - w / 2 + (Math.sin(g) * w) / 2;
      const p: Vec3 = [x + (Math.cos(g) * w) / 2, y, wobble(draw, deep - 0.5)];
      const t = x / wide + 0.5 + (Math.cos(g) * w) / 2 / wide;
      paint.bags.solids.add({
        p: along(p, n, 0.02),
        n,
        dir: [0, 0, 1],
        w: 0.24 + 0.16 * draw(),
        h: 0.013,
        mark: MARK.streak,
        row: hue.main,
        tone: this.#tone(t, y) + 0.01 + wobble(draw, 0.05),
        face: 0,
        seed: draw(),
      });
    }
  }
}

/** Raises a wall of arches along x. */
export const span = (site: Site, how: Spanned): Wall =>
  new Span(site, how).build();

/** Takes down what hangs in the air: over an arch a wall stands only while it still leans on a pier, on one side or the other. */
export function borne(broken: Top, arches: readonly Arch[], wide: number): Top {
  const count = Math.ceil(wide / 0.08);
  /** What an upright strip rests on: the highest arch below its top, or the ground. If it falls, it falls to the foot of that arch. */
  const strips = Array.from({ length: count }, (_, i) => {
    const top = broken((i + 0.5) / count);
    const x = ((i + 0.5) / count - 0.5) * wide;
    let low = -9;
    let foot: number | undefined;
    for (const arch of arches) {
      const u = crownAt(arch, x);
      if (u === undefined || u >= top || u <= low) continue;
      [low, foot] = [u, arch.v ?? -2];
    }
    return { top, low, foot, isHeld: foot === undefined };
  });
  for (const all of [strips, strips.toReversed()]) {
    for (const [i, strip] of all.entries()) {
      const last = all[i - 1];
      if (strip.isHeld || last?.isHeld !== true) continue;
      const high = Math.min(strip.top, last.top);
      if (high > Math.max(strip.low, last.low) + 0.2) strip.isHeld = true;
    }
  }
  return (t) => {
    const i = clamp(Math.floor(t * count), 0, count - 1);
    const { foot, isHeld } = strips[i] as (typeof strips)[number];
    return isHeld || foot === undefined ? broken(t) : Math.min(broken(t), foot);
  };
}

interface Coping {
  /** How high the wall is at each place, and how high above that the stones lie. */
  readonly y: Top;
  readonly base?: number;
  readonly h: number;
  readonly w: number;
  /** How far they stand out. */
  readonly out: number;
  readonly broken?: Top | undefined;
}

/** Coping stones along both edges of a span, that follow its top. */
export function coping(
  site: Site,
  wide: number,
  deep: number,
  { y, base = 0, h, w, out, broken }: Coping,
  draw: Draw,
): void {
  const n = Math.round(wide / 0.85);
  const isLost = (t: number): boolean =>
    broken !== undefined &&
    Math.min(broken(t - 0.6 / n), broken(t), broken(t + 0.6 / n)) < y(t) - 0.2;
  for (const s of SIDES) {
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * wide;
      const t = x / wide + 0.5;
      if (draw() < site.decay * 0.2 || isLost(t)) continue;
      const tilt = Math.atan2(y(t + 0.01) - y(t - 0.01), 0.02 * wide);
      const z = s * (deep / 2 + out - w / 2);
      const long = (wide / n / Math.cos(tilt)) * 0.99;
      const size: Vec3 = [long, h * (0.95 + 0.08 * draw()), w];
      const tone = -0.04 + wobble(draw, 0.1);
      site
        .joiner(frameAt(x, y(t) + h / 2 + base, z, 0))
        .box([0, 0, 0], size, site.hue.trim, tone, tilt);
    }
  }
}

/** The blocks an arch springs from, on top of its pier. */
export function imposts(
  site: Site,
  [x, y]: readonly [number, number],
  wide: number,
  deep: number,
  draw: Draw,
): void {
  if (draw() < site.decay * 0.2) return;
  const { trim } = site.hue;
  const joiner = site.joiner(frameAt(x, y, 0, 0));
  const cap: Vec3 = [wide + 0.24, 0.2, deep + 0.24];
  joiner.box([0, 0, 0], cap, trim, -0.03 + wobble(draw, 0.06));
  const neck: Vec3 = [wide + 0.12, 0.16, deep + 0.12];
  joiner.box([0, -0.17, 0], neck, trim, -0.08);
}

/** Plants gathered at the foot of each pier, on both sides. */
export function pierBeds(
  site: Site,
  places: readonly number[],
  { pier, deep, out }: Readonly<Record<"pier" | "deep" | "out", number>>,
): void {
  const draw = site.draws("feet");
  const spots: Bedded[] = [];
  for (const x of places) {
    for (const s of SIDES) {
      for (let k = 0; k < (site.rank > 1 ? 3 : 2); k++) {
        if (draw() < 0.22) continue;
        spots.push({
          x: x + wobble(draw, pier + 1.3),
          z: s * (deep / 2 + out * (0.35 + 0.8 * draw())),
          back: draw(),
        });
      }
    }
  }
  garden(site, spots, draw, 1.1);
}

/** How high a bridge's road is, from low at both ends to its crown. */
export const arched =
  (high: number): Top =>
  (t) =>
    lerp(0.42, 1, smooth(-0.02, 0.36, Math.min(t, 1 - t))) * high;
