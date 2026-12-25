// Water that people have led somewhere: a round basin with its spout, and a long fall
// from a channel high on a wall.

import {
  TAU,
  type Vec3,
  drawsFrom,
  lerp,
  noise,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { frameAt, placeIn, wayIn, within } from "../home/space.ts";
import { SIDES } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { gridOf } from "../surface.ts";
import type { Matrix4 } from "../three.ts";
import { block } from "./courses.ts";
import { floor } from "./ground.ts";
import type { Site } from "./site.ts";
import { roundWall } from "./walls.ts";

/** How high the spout of a fountain is. */
const SPOUT = 1.5;

interface Fountain {
  readonly radius: number;
  readonly seed: number;
  /** Whether it is dry, and whether its water falls from somewhere else and not from a spout. */
  readonly isDry: boolean;
  readonly isFed: boolean;
}

/** A round basin with water in it, or grass where it has run dry. */
export function fountain(
  site: Site,
  frame: Matrix4,
  { radius: r, seed, isDry, isFed }: Fountain,
): void {
  const draw = drawsFrom(seed);
  const profile = [
    [r * 1.02, -1.2],
    [r, 0.52],
  ] as const;
  roundWall(site, frame, profile, seed, {
    thick: 0.24,
    ivy: site.wild * 0.35,
    course: 0.26,
    long: 0.5,
    drawn: 0.7,
    foot: 0.5,
    hasInside: true,
  });
  const n = Math.round(r * 9);
  for (let i = 0; i < n; i++) {
    if (draw() <= site.decay * 0.25) continue;
    const a = (i / n) * TAU;
    const d = r - 0.08;
    const at = frameAt(Math.sin(a) * d, 0.58, Math.cos(a) * d, a);
    block(site, within(frame, at), draw, {
      size: [(TAU * r) / n - 0.01, 0.15, 0.4],
      row: site.hue.trim,
      tone: -0.03 + wobble(draw, 0.08),
      rough: 0.015,
    });
  }
  if (isDry) {
    const tufts = Math.round(60 * r * r);
    const turf = within(frame, frameAt(0, 0.3, 0, 0));
    floor(site, turf, r - 0.1, { seed, tufts });
    return;
  }
  const top = within(frame, frameAt(0, 0.42, 0, 0));
  floor(site, top, r - 0.16, { row: R.water, tone: 0.1, seed });
  for (let i = 0; i < 26 * r; i++) {
    const a = draw() * TAU;
    const d = Math.sqrt(draw()) * (r - 0.35);
    site.paint.bags.stains.add({
      p: placeIn(frame, Math.sin(a) * d, 0.43, Math.cos(a) * d),
      n: UP,
      dir: [1, 0, wobble(draw, 0.3)],
      w: 0.2 + 0.3 * draw(),
      h: 0.05 + 0.06 * draw(),
      mark: MARK.puff,
      row: draw() < 0.5 ? R.sky : R.mist,
      tone: 0.02 + 0.2 * draw(),
      face: 0,
      lift: 0.01,
      seed: draw(),
    });
  }
  if (!isFed) spout(site, frame, r, draw);
}

/** A stone arm on a post, and water that falls from it in threads. */
function spout(site: Site, frame: Matrix4, r: number, draw: Draw): void {
  const { trim } = site.hue;
  for (const [y, z, size, tone] of [
    [SPOUT / 2 - 0.3, -r - 0.05, [0.62, SPOUT + 0.7, 0.5], -0.06],
    [SPOUT + 0.12, -r - 0.05, [0.86, 0.2, 0.72], 0],
    [SPOUT - 0.28, -r + 0.38, [0.24, 0.16, 0.6], -0.02],
  ] as const) {
    const at = within(frame, frameAt(0, y, z, 0));
    block(site, at, draw, { size, row: trim, tone, rough: 0.02 });
  }
  for (let i = 0; i < 110; i++) {
    const k = draw();
    const y = lerp(SPOUT - 0.36, 0.44, k * k);
    site.paint.bags.bloom.add({
      p: placeIn(
        frame,
        (draw() - 0.5) * 0.12 * (1 + k),
        y,
        -r + 0.68 + 0.16 * k + wobble(draw, 0.05),
      ),
      n: wayIn(frame, 0, 0.3, 1),
      dir: UP,
      w: 0.14 + 0.1 * draw(),
      h: 0.018 + 0.016 * draw(),
      mark: MARK.streak,
      row: draw() < 0.6 ? R.sky : R.daisy,
      tone: 0.1 * draw(),
      face: 0.7,
      seed: draw(),
    });
  }
}

interface Cascade {
  /** How high its lip is, and how wide. */
  readonly high: number;
  readonly wide: number;
  /** The radius of the basin it falls into. */
  readonly radius: number;
  readonly seed: number;
  /** Whether there is wall behind it at a place. */
  readonly hasWall: (x: number, y: number) => boolean;
}

/** One strand of falling water. */
interface Strand {
  readonly w: number;
  /** How far down it holds together. */
  readonly end: number;
  /** Where across it is, a share of the way down, and half its width there. */
  readonly x: (k: number) => number;
  readonly half: (k: number) => number;
}

/**
 * Water let go from a stone lip high on a wall. It leaves as one bright sheet and soon
 * parts into ragged strands that widen as they fall, thin out into threads and drops,
 * and end in mist over the basin. The wall behind it is dark and green with wet.
 */
class Falling {
  readonly #site: Site;
  readonly #frame: Matrix4;
  readonly #how: Cascade;
  readonly #draw: Draw;
  /** How far out it lands. */
  readonly #out: number;

  constructor(site: Site, frame: Matrix4, how: Cascade) {
    this.#site = site;
    this.#frame = frame;
    this.#how = how;
    this.#draw = drawsFrom(how.seed);
    this.#out = how.radius * 0.72 + 0.3;
  }

  /** Where it is a share of the way down. */
  #path(k: number): Vec3 {
    return [
      0,
      lerp(this.#how.high, 0.46, k * k * 0.82 + k * 0.18),
      lerp(0.75, this.#out, 1 - (1 - k) ** 2),
    ];
  }

  #at(x: number, y: number, z: number): Vec3 {
    return placeIn(this.#frame, x, y, z);
  }
  #way(x: number, y: number, z: number): Vec3 {
    return wayIn(this.#frame, x, y, z);
  }

  build(): void {
    this.#lip();
    for (const [i, strand] of this.#strands().entries()) {
      this.#strand(strand, i);
    }
    this.#drops();
    this.#mist();
    this.#boil();
    this.#wet();
  }

  #lip(): void {
    const { high, wide } = this.#how;
    const { trim, step } = this.#site.hue;
    const cut = (at: Vec3, size: Vec3, tone: number, rough: number): void =>
      block(this.#site, within(this.#frame, frameAt(...at, 0)), this.#draw, {
        size,
        row: trim,
        tone,
        rough,
      });
    cut([0, high - 0.16, 0.3], [wide * 2.4, 0.26, 1.1], step, 0.02);
    for (const s of SIDES) {
      cut([s * wide * 1.15, high + 0.08, 0.3], [0.18, 0.3, 1.1], step, 0.02);
    }
    for (const e of [-0.6, 0.6]) {
      cut([e * wide, high - 0.48, 0.2], [0.3, 0.44, 0.6], step - 0.05, 0.03);
    }
  }

  /** They leave the lip side by side and wander apart. */
  #strands(): readonly Strand[] {
    const { high, wide, seed } = this.#how;
    return (
      [
        [-0.58, 0.24, 0.8],
        [0.02, 0.4, 1],
        [0.66, 0.2, 0.62],
      ] as const
    ).map(([x, w, end], i) => ({
      w,
      end,
      x: (k) =>
        x * wide * (0.7 + 1.3 * k) +
        0.5 * wide * k * (noise(k * 5 + i * 7, seed) - 0.5),
      half: (k) =>
        wide *
        w *
        (0.95 + 1.1 * k) *
        (0.55 + 0.9 * noise(k * high * 0.55 + i * 9, seed + 3)) *
        (k < 0.06 ? 1.25 : 1) *
        smooth(1, 0.72, k / end) ** 0.6,
    }));
  }

  #strand({ w, end, x, half }: Strand, i: number): void {
    const { high, wide, seed } = this.#how;
    const draw = this.#draw;
    const ragged = (k: number, side: number): number =>
      0.62 + 0.6 * noise(k * high * 2.3 + side * 5 + i * 11, seed + side);
    const sheet = gridOf(
      (u, v) => {
        const k = v * end;
        const p = this.#path(k);
        const a = (u - 0.5) * 2;
        const off = a * 0.78 * half(k) * ragged(k, a > 0 ? 1 : 2);
        return [x(k) + off, p[1], p[2] + 0.09 * (1 - a * a) + i * 0.02];
      },
      4,
      Math.round(12 + high * 5),
    );
    this.#site.joiner(this.#frame).add(sheet, R.foam, 0.13 + 0.04 * i);
    // Its light and its shade: long soft pulls of paint that stray past the edge.
    for (let c = 0; c < high * (12 + 44 * w); c++) {
      const k = draw() * Math.min(1, end * 1.12);
      const a = (draw() - 0.5) * 2.2;
      const p = this.#path(k);
      const isEdge = Math.abs(a) > 0.8;
      const isBlue = !isEdge && draw() < 0.16 - 0.1 * k;
      const bulge = 0.12 * (1 - Math.min(1, a * a));
      this.#site.paint.bags.bloom.add({
        p: this.#at(
          x(k) + a * Math.max(0.05 * wide, half(k)),
          p[1],
          p[2] + bulge + 0.03 + i * 0.02,
        ),
        n: this.#way(a * 0.3, 0.3, 1),
        dir: this.#way(...sub(this.#path(Math.min(1, k + 0.03)), p)),
        w: (0.16 + 0.42 * draw()) * (isEdge ? 0.6 : 1),
        h: (0.016 + 0.055 * draw()) * (isEdge ? 0.55 : 1) * (1 + 0.5 * k),
        mark: MARK.streak,
        row: isBlue ? R.water : R.foam,
        tone: isBlue ? 0.34 : 0.04 + 0.14 * draw() + 0.05 * k,
        face: 0.3,
        seed: draw(),
      });
    }
  }

  /** Drops that have left the strands. */
  #drops(): void {
    const { high, wide } = this.#how;
    const draw = this.#draw;
    for (let i = 0; i < 60 + high * 26; i++) {
      const k = 0.25 + 0.75 * draw() ** 0.7;
      const p = this.#path(k);
      this.#site.paint.bags.bloom.add({
        p: this.#at(
          (draw() - 0.5) * wide * (1.8 + 2.4 * k),
          p[1],
          p[2] + (draw() - 0.5) * 0.5 * k,
        ),
        n: this.#way(0, 0.4, 1),
        dir: this.#way(wobble(draw, 0.3), -1, 0.05),
        w: 0.03 + 0.07 * draw(),
        h: 0.012 + 0.012 * draw(),
        mark: MARK.dab,
        row: R.foam,
        tone: 0.02 + 0.12 * draw(),
        face: 0.7,
        seed: draw(),
      });
    }
  }

  /** Mist, thickest over the basin and drifting up the lower third of the fall. */
  #mist(): void {
    const { high, radius: r } = this.#how;
    const draw = this.#draw;
    for (let i = 0; i < 9 + 1.6 * high; i++) {
      const u = draw() ** 1.8;
      const w = (0.3 + 0.4 * draw()) * (0.5 + 0.35 * r) * (1 - 0.3 * u);
      this.#site.paint.bags.stains.add({
        p: this.#at(
          (draw() - 0.5) * r * (1.7 - 0.7 * u),
          0.5 + u * Math.min(2.2, high * 0.2),
          this.#out + (draw() - 0.35) * r * 0.9 * (1 - u),
        ),
        n: this.#way(0, 0.5, 1),
        dir: this.#way(draw() - 0.5, 0.6, 0),
        w,
        h: w * 0.8,
        mark: MARK.puff,
        row: R.foam,
        tone: 0.06 + 0.1 * draw(),
        face: 1,
        lift: 0.02,
        seed: draw(),
      });
    }
  }

  /** The boil where it lands, and rings that go out from it. */
  #boil(): void {
    const { radius: r } = this.#how;
    const draw = this.#draw;
    for (let i = 0; i < 260; i++) {
      const a = draw() * TAU;
      const d = (r - 0.35) * draw() ** 1.3;
      const near = 1 - d / r;
      this.#site.paint.bags.bloom.add({
        p: this.#at(
          Math.sin(a) * d,
          0.45 + 0.42 * draw() * near * near,
          this.#out + Math.cos(a) * d,
        ),
        n: this.#way(0, 1, 0.4),
        dir: this.#way(Math.cos(a), 0.2 * near, -Math.sin(a)),
        w: 0.05 + 0.07 * draw(),
        h: 0.022 + 0.04 * draw() * near,
        mark: draw() < 0.8 ? MARK.clump : MARK.dab,
        row: R.foam,
        tone: 0.12 * (draw() - 0.4),
        face: 0.4,
        seed: draw(),
      });
    }
  }

  /** Wet stone behind it, and moss that lives on the spray. */
  #wet(): void {
    const { high, wide, hasWall } = this.#how;
    const { hue, paint } = this.#site;
    const draw = this.#draw;
    const n = this.#way(0, 0, 1);
    const dir = this.#way(0, 1, 0);
    for (let i = 0; i < high * 26; i++) {
      const y = high - 0.5 - (high - 0.8) * draw();
      const k = 1 - y / high;
      const x = (draw() + draw() - 1) * wide * (1.5 + 1.5 * k);
      const isMoss = draw() < 0.24;
      if (!hasWall(x, y)) continue;
      const long = 0.4 + 0.7 * draw();
      paint.bags.stains.add({
        p: this.#at(x, y, 0.03),
        n,
        dir,
        w: long,
        h: 0.16 + 0.22 * draw(),
        mark: MARK.puff,
        row: isMoss ? R.moss : hue.main,
        tone: hue.tone - (isMoss ? 0.12 : 0.2 + 0.08 * draw()),
        face: 0,
        lift: 0.03,
        seed: draw(),
      });
      if (draw() >= 0.5) continue;
      paint.bags.solids.add({
        p: this.#at(x, y, 0.035),
        n,
        dir,
        w: long * 0.8,
        h: 0.012 + 0.02 * draw(),
        mark: MARK.streak,
        row: hue.main,
        tone: hue.tone - 0.17,
        face: 0,
        lift: 0.016,
        seed: draw(),
      });
    }
  }
}

export const cascade = (site: Site, frame: Matrix4, how: Cascade): void =>
  new Falling(site, frame, how).build();
