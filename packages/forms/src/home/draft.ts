// A home as it is drawn up. It is drawn in `u`, which runs toward the side the
// home grew to, so one plan gives a house and its mirror image. The front faces +z.

import type { Stream } from "@gaia/numbers";
import type { Weight } from "../form.ts";
import type { Tradition } from "./traditions.ts";
import {
  type Both,
  Drum,
  type Eave,
  type Side,
  Span,
  type SpanAsked,
  type Volume,
  both,
} from "./volumes.ts";

const QUARTER = Math.PI / 2;

export interface Door {
  readonly wall: Volume;
  readonly x: number;
  readonly z: number;
}

export interface Porch {
  readonly x0: number;
  readonly x1: number;
  /** Where it meets the wall, and where it ends. */
  readonly back: number;
  readonly front: number;
  /** How high its beam lies. */
  readonly y: number;
  /** How far its roof rises, as a gable or leaning on the wall. With neither it lies under the roof of the house. */
  readonly gable: number;
  readonly lean: number;
  /** Whether it is only a hood on brackets. */
  readonly isHood: boolean;
  readonly hasRail: boolean;
  readonly isArcade: boolean;
  readonly isSmall: boolean;
}

/** A chimney over a point of a span's frame, or the pipe of a stove. */
export interface Stack {
  readonly on: Span;
  readonly x: number;
  readonly z: number;
  readonly isPipe: boolean;
}

/** Dormers in a row on one slope of a span, a share `down` of the way from its ridge. */
export interface Dormers {
  readonly on: Span;
  readonly side: Side;
  readonly many: number;
  readonly down: number;
}

/** What a tradition says of every span. */
type Shaped = "flare" | "ov" | "oz" | "thick" | "soft";

/** What may be said of any span. */
type Common = Partial<
  Pick<SpanAsked, "ov" | "oz" | "thick" | "skin" | "isBarn" | "isTower" | "run">
> & {
  /** How steep its roof is, against the tradition's own. */
  readonly pitch?: number;
};
interface AlongAsked extends Common {
  /** Bends it a little out of true. */
  readonly turn?: number;
  readonly hipOut?: number;
  readonly hipIn?: number;
  readonly frontOver?: Eave;
  readonly backOver?: Eave;
}
interface AcrossAsked extends Common {
  readonly hipFront?: number;
  readonly hipBack?: number;
  /** How much farther out than its gable is wide a slope sweeps. */
  readonly sweepOut?: number;
  readonly sweepIn?: number;
}
type LeanAsked = Omit<Common, "pitch"> & {
  readonly h?: number;
  readonly rise?: number;
};
type TowerAsked = { readonly spread?: number; readonly from?: number };
/** A porch without what it leaves out. */
type PorchAsked = Partial<Porch> & Pick<Porch, "y">;

/** Which way the slope of a lean-to falls: outward, inward, to the back or to the front. */
export type Fall = "out" | "in" | "back" | "front";

/** Where a glasshouse may stand: a warm wall, and the side of the house it is on. */
export interface Glass {
  readonly u: number;
  readonly z: number;
  readonly fall: "out" | "in" | "front";
}

export class Draft {
  readonly t: Tradition;
  readonly weight: Weight;
  /** The side the home grew to. */
  readonly m: Side;
  /** Height of a wall of one storey, of the main house, and whether it stays low. */
  readonly one: number;
  readonly main: number;
  readonly low: boolean;
  readonly volumes: Volume[] = [];
  readonly stacks: Stack[] = [];
  readonly dormers: Dormers[] = [];
  porch: Porch | undefined;
  glass: Glass | undefined;
  hasLoft = false;
  readonly #draw: Stream;
  #door: Door | undefined;

  constructor(t: Tradition, weight: Weight, m: Side, draw: Stream) {
    this.t = t;
    this.weight = weight;
    this.m = m;
    this.#draw = draw;
    this.one = t.floor + 0.3;
    // Thatch climbs to a second floor only in a big house.
    this.low = t.low || (t.cover === "thatch" && weight < 3);
    this.main = this.#mainHeight();
  }

  #mainHeight(): number {
    const { one, low, weight } = this;
    if (weight < 3) return one;
    if (low) return one + 0.35;
    const tall =
      this.t.cover === "thatch" ? one + this.t.floor * 0.8 : this.two;
    return weight === 4 ? tall + 0.35 : tall;
  }

  /** Height of walls of two storeys. */
  get two(): number {
    return this.one + this.t.floor * 0.98;
  }

  /** Whether a slope may sweep out far below its eave. */
  get sweeps(): boolean {
    return this.t.pitch > 1 && !this.t.coping;
  }

  /** Whether a wall may be higher than one storey beside the main house. */
  get climbs(): boolean {
    return this.weight >= 3 && !this.low;
  }

  /** Whether its towers are square. */
  get buildsSquare(): boolean {
    return this.t.cover === "pantile" || this.t.coat === "logs";
  }

  /** How thick a tower is that would be `radius` in a large home. A great house shows it over the trees. */
  girth(radius: number): number {
    return this.weight === 4 ? radius * 1.12 : radius;
  }

  get door(): Door {
    if (this.#door === undefined) throw new Error("This home has no door");
    return this.#door;
  }

  range(low: number, high: number): number {
    return this.#draw.range(low, high);
  }

  flip(share = 0.5): boolean {
    return this.#draw.next() < share;
  }

  #sided<T>(out: T, inward: T): Both<T> {
    return both((s) => (s === this.m ? out : inward));
  }

  #span(asked: Omit<SpanAsked, Shaped> & Partial<SpanAsked>): Span {
    const { flare, ov, oz, thick, soft } = this.t;
    const span = new Span({ flare, ov, oz, thick, soft, ...asked });
    this.volumes.push(span);
    return span;
  }

  /** A span whose ridge runs along the front. */
  along(
    id: string,
    [u0, u1]: readonly [number, number],
    [front, back]: readonly [number, number],
    h: number,
    asked: AlongAsked = {},
  ): Span {
    const { hip } = this.t;
    const {
      turn = 0,
      pitch = 1,
      hipOut = hip,
      hipIn = hip,
      frontOver,
      backOver,
      ...rest
    } = asked;
    const half = (front - back) / 2;
    return this.#span({
      id,
      x: (this.m * (u0 + u1)) / 2,
      z: (front + back) / 2,
      turn: QUARTER + turn * this.m,
      wide: { [-1]: half, 1: half },
      l: u1 - u0,
      h,
      rise: this.t.pitch * pitch * half,
      hip: this.#sided(hipOut, hipIn),
      over: { [-1]: frontOver, 1: backOver },
      ...rest,
    });
  }

  /** A span whose gable faces the garden. */
  across(
    id: string,
    [u0, u1]: readonly [number, number],
    [front, back]: readonly [number, number],
    h: number,
    asked: AcrossAsked = {},
  ): Span {
    const { hip } = this.t;
    const {
      pitch = 1,
      hipFront = hip,
      hipBack = hip,
      sweepOut = 0,
      sweepIn = 0,
      ...rest
    } = asked;
    const half = (u1 - u0) / 2;
    return this.#span({
      id,
      x: (this.m * (u0 + u1)) / 2,
      z: (front + back) / 2,
      // As in `along`, no turn at all times `m`.
      turn: this.m === 1 ? 0 : -0,
      wide: this.#sided(half + sweepOut, half + sweepIn),
      l: front - back,
      h,
      rise: this.t.pitch * pitch * half,
      hip: { [-1]: hipBack, 1: hipFront },
      ...rest,
    });
  }

  /** A room pushed out in front of the wall at `u`, under the slope of another span. */
  roomUnder(
    beneath: Span,
    { u, from, to }: Readonly<Record<"u" | "from" | "to", number>>,
  ): void {
    this.#span({
      id: "room",
      x: (this.m * (u + from + to)) / 2 + (this.m * u) / 2,
      z: -0.69,
      turn: QUARTER,
      wide: { [-1]: 1.31, 1: 1.31 },
      l: to - from,
      h: 2,
      rise: 1,
      beneath,
    });
  }

  #turnOf(fall: Fall): number {
    if (fall === "back") return QUARTER;
    if (fall === "front") return -QUARTER;
    return (fall === "out") === this.m > 0 ? 0 : Math.PI;
  }

  /** A lean-to against the wall at (u, z), `deep` and `long`. Its roof meets that wall at `high`. */
  lean(
    id: string,
    [u, z]: readonly [number, number],
    fall: Fall,
    [deep, long]: readonly [number, number],
    high: number,
    asked: LeanAsked = {},
  ): Span {
    const { t } = this;
    const low = Math.max(1.75, high - deep * Math.min(0.62, t.pitch * 0.55));
    return this.#span({
      id,
      x: this.m * u,
      z,
      turn: this.#turnOf(fall),
      wide: { [-1]: 0, 1: deep },
      l: long,
      h: low,
      rise: high - low,
      flare: 1,
      ov: Math.min(0.35, t.ov),
      oz: Math.min(0.25, t.oz),
      thick: t.thick * 0.7,
      ...asked,
    });
  }

  tower(
    id: string,
    [u, z]: readonly [number, number],
    radius: number,
    h: number,
    asked: TowerAsked = {},
  ): Drum {
    const rise = radius * Math.max(1.5, this.t.pitch * 1.75);
    const drum = new Drum({ id, x: this.m * u, z, radius, h, rise, ...asked });
    this.volumes.push(drum);
    return drum;
  }

  /** A square tower. */
  square(
    id: string,
    [u, z]: readonly [number, number],
    w: number,
    h: number,
  ): Span {
    return this.across(id, [u - w / 2, u + w / 2], [z + w / 2, z - w / 2], h, {
      hipFront: 1,
      hipBack: 1,
      run: w / 2 - 0.05,
      pitch: Math.max(1, 0.95 / this.t.pitch),
      ov: 0.45,
      oz: 0.45,
      isTower: true,
    });
  }

  /** A tower as this tradition builds it, round or square. */
  raised(
    id: string,
    at: readonly [number, number],
    radius: number,
    h: number,
  ): void {
    if (this.buildsSquare) {
      this.square(id, at, radius * 1.75, h);
    } else this.tower(id, at, radius, h);
  }

  /** The tower of a large home. */
  spire(at: readonly [number, number], radius: number, h: number): void {
    const more = this.weight === 4 ? this.t.floor * 0.85 : 0;
    this.raised("tower", at, this.girth(radius), h + more);
  }

  doorIn(wall: Volume, u: number, z: number): void {
    this.#door = { wall, x: this.m * u, z };
  }

  porchOver(
    [u0, u1]: readonly [number, number],
    [back, front]: readonly [number, number],
    asked: PorchAsked,
  ): void {
    const [a, b] = [this.m * u0, this.m * u1];
    this.porch = {
      x0: Math.min(a, b),
      x1: Math.max(a, b),
      back,
      front,
      gable: 0,
      lean: 0,
      isHood: false,
      hasRail: false,
      isArcade: false,
      isSmall: false,
      ...asked,
    };
  }

  /** The porch this tradition likes: a small gable of its own, a roof along the wall, or only a hood on brackets. */
  entry(u: number, z: number, wallHeight: number, wide: number): void {
    const { t } = this;
    const y = Math.min(2.35, wallHeight - 0.25);
    const about = (half: number): [number, number] => [u - half, u + half];
    if (t.porch === "hood") {
      const asked = { y: y + 0.05, isHood: true, gable: 0.75 };
      this.porchOver(about(0.85), [z, z + 0.75], asked);
    } else if (t.porch === "veranda") {
      const lean = Math.min(0.75, wallHeight - y - 0.02 + 0.3);
      const asked = { y, lean, hasRail: true };
      this.porchOver(about(wide * 0.9), [z, z + 1.55], asked);
    } else if (t.porch === "arcade") {
      const asked = { y: y + 0.1, lean: 0.55, isArcade: true };
      this.porchOver(about(wide * 0.85), [z, z + 1.5], asked);
    } else {
      const gable = t.soft > 0.2 ? 1.1 : Math.min(1.7, 0.6 + t.pitch * 0.95);
      this.porchOver(about(wide / 2), [z, z + 1.45], { y, gable });
    }
  }

  /** The porch along a wall that a tradition of verandas rails, and one of arcades sets on arches. */
  verandaOver(
    along: readonly [number, number],
    out: readonly [number, number],
    asked: Pick<Porch, "y" | "lean"> & { readonly hasRail?: boolean },
  ): void {
    const { porch } = this.t;
    this.porchOver(along, out, {
      hasRail: porch === "veranda",
      isArcade: porch === "arcade",
      ...asked,
    });
  }

  stack(on: Span, x: number, z: number, isPipe = false): void {
    this.stacks.push({ on, x, z, isPipe });
  }

  /** Dormers, as many as may be, on the slope that falls to the outer side, the inner, the front or the back. */
  dormer(on: Span, fall: Fall, many: number, down: number): void {
    const sides = {
      out: this.m,
      in: this.m === 1 ? -1 : 1,
      front: -1,
      back: 1,
    } as const;
    this.dormers.push({ on, side: sides[fall], many, down });
  }

  /** Sets the house evenly about its origin from side to side, so the ground it is given fits it. */
  center(): void {
    const xs = this.volumes.flatMap(reachOf);
    const by = -(Math.min(...xs) + Math.max(...xs)) / 2;
    for (const v of this.volumes) v.shift(by);
    this.#door = { ...this.door, x: this.door.x + by };
    const { porch } = this;
    if (porch === undefined) return;
    this.porch = { ...porch, x0: porch.x0 + by, x1: porch.x1 + by };
  }
}

/** How far a volume reaches from side to side. */
function reachOf(v: Volume): number[] {
  if (v.round) return [v.x - v.radius, v.x + v.radius];
  const { elements: e } = v.frame;
  return [-v.wide[-1], v.wide[1]].flatMap((x) =>
    [-1, 1].map((end) => e[0] * x + e[8] * ((end * v.l) / 2) + e[12]),
  );
}
