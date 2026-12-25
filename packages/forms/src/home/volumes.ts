// The stretches of building a home is made of. In a span's own frame the ridge
// runs along z at x = 0. A side of -1 or 1 names a slope and the wall under it, or
// a gable end.

import { clamp, lerp } from "@gaia/numbers";
import { Matrix4, Vector3 } from "../three.ts";
import { frameAt } from "./space.ts";

export type Side = -1 | 1;
export const SIDES: readonly Side[] = [-1, 1];
export type Both<T> = Readonly<Record<Side, T>>;
/** One thing for each side. */
export const both = <T>(of: (side: Side) => T): Both<T> => ({
  [-1]: of(-1),
  1: of(1),
});

/** How far down the slope a point lies that is a share `k` of the way out from the ridge. A flare above 1 is steep at the ridge and sweeps out at the eave. */
export const flared = (k: number, flare: number): number =>
  1 - (1 - clamp(k)) ** flare;

/** What walls a volume has. One on posts is open, and keeps wood dry. */
export type Skin = "wall" | "rough" | "posts" | "glass";

/** Where a volume stands: its place on the ground, and how it is turned. */
abstract class Standing {
  readonly z: number;
  /** From its own frame to the house's, and back. */
  readonly frame: Matrix4;
  readonly back: Matrix4;
  #x: number;

  constructor(x: number, z: number, frame: Matrix4) {
    this.#x = x;
    this.z = z;
    this.frame = frame;
    this.back = frame.clone().invert();
  }

  get x(): number {
    return this.#x;
  }

  /** Moves it sideways. Only the plan does so, once it knows how wide the house has grown. */
  shift(by: number): void {
    this.#x += by;
    this.frame.setPosition(this.#x, 0, this.z);
    this.back.copy(this.frame).invert();
  }

  /** Whether a point of its own frame lies between its walls, or no more than `margin` outside them. */
  abstract within(x: number, z: number, margin?: number): boolean;

  /** The same for a point of the house's ground. */
  covers(x: number, z: number, margin = 0): boolean {
    const p = new Vector3(x, 0, z).applyMatrix4(this.back);
    return this.within(p.x, p.z, margin);
  }
}

/** An eave of its own for one slope: how far it reaches past the wall, and how high it hangs. */
export interface Eave {
  readonly ov: number;
  readonly eave?: number;
}

export interface SpanAsked {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  /** Where it stands, if that isn't on the ground of the house: a dormer stands on a roof. */
  readonly frame?: Matrix4;
  /** How far the wall on each side stands from the ridge. At 0 there is no slope: it leans on something there. */
  readonly wide: Both<number>;
  /** Its length along the ridge, the height of its walls, and how far the ridge rises above them. */
  readonly l: number;
  readonly h: number;
  readonly rise: number;
  readonly flare: number;
  readonly ov: number;
  readonly oz: number;
  /** How deep the edge of its roof is, and how round its ridge. */
  readonly thick: number;
  readonly soft: number;
  /** How much of each end is hipped, from 0 for a full gable to 1. */
  readonly hip?: Both<number>;
  /** How far a full hip runs in from the end wall, where that isn't left to its size. */
  readonly run?: number;
  readonly over?: Both<Eave | undefined>;
  readonly skin?: Skin;
  readonly isBarn?: boolean;
  readonly isTower?: boolean;
  /** The span whose roof it was pushed out under. It has walls then, and no roof of its own. */
  readonly beneath?: Span;
}

/** One slope of a roof: how far out its eave is from the ridge, and how high. */
export interface Slope {
  readonly reach: number;
  readonly eave: number;
  /** Whether it runs down over a porch. */
  readonly isLong: boolean;
}

/** A stretch of building under one ridge. */
export class Span extends Standing {
  readonly round = false;
  /** Whether it hangs on another volume, clear of the ground. */
  readonly hangs = false;
  readonly id: string;
  readonly turn: number;
  readonly wide: Both<number>;
  readonly w: number;
  readonly l: number;
  readonly h: number;
  readonly rise: number;
  readonly top: number;
  /** How far its middle lies from its ridge. */
  readonly cx: number;
  readonly flare: number;
  readonly oz: number;
  readonly thick: number;
  readonly hip: Both<number>;
  readonly skin: Skin;
  readonly isBarn: boolean;
  readonly isTower: boolean;
  /** The sides that have a slope, those slopes, and how high the walls under them are. */
  readonly sides: readonly Side[];
  readonly slopes: Both<Slope | undefined>;
  readonly eaves: Both<number>;
  readonly beneath: Span | undefined;
  readonly hasOwnRoof: boolean;
  readonly #soft: number;
  /** How far the hip of each end runs in from the edge of the roof. */
  readonly #run: Both<number>;
  readonly #intoBeneath: Matrix4 | undefined;

  constructor(asked: SpanAsked) {
    const { x, z, turn } = asked;
    super(x, z, asked.frame ?? frameAt(x, 0, z, turn));
    const { wide, l, h, rise, oz, hip = { [-1]: 0, 1: 0 }, beneath } = asked;
    this.id = asked.id;
    this.turn = asked.turn;
    this.wide = wide;
    this.w = wide[-1] + wide[1];
    this.l = l;
    this.h = h;
    this.rise = rise;
    this.top = h + rise;
    this.cx = (wide[1] - wide[-1]) / 2;
    this.flare = asked.flare;
    this.oz = oz;
    this.thick = asked.thick;
    this.#soft = asked.soft;
    this.hip = hip;
    this.skin = asked.skin ?? "wall";
    this.isBarn = asked.isBarn ?? false;
    this.isTower = asked.isTower ?? false;
    this.sides = SIDES.filter((s) => wide[s] > 0);
    this.eaves = both((s) => (wide[s] > 0 ? this.#wallUnder(s) : this.top));
    this.slopes = both((s) =>
      wide[s] > 0 ? this.#slopeOf(s, asked) : undefined,
    );
    const full = (asked.run ?? Math.min(this.w * 0.36, l * 0.4)) + oz;
    this.#run = both((e) => (hip[e] >= 1 ? full : hip[e] * this.w * 0.4));
    this.beneath = beneath;
    this.hasOwnRoof = beneath === undefined;
    this.#intoBeneath = beneath?.back.clone().multiply(this.frame);
  }

  /** A wall farther out from the ridge than its opposite is lower. */
  #wallUnder(s: Side): number {
    const near = Math.min(this.wide[-1] || 99, this.wide[1] || 99);
    const down = (this.wide[s] - near) * (this.rise / near) * 0.7;
    return Math.max(1.75, this.h - down);
  }

  #slopeOf(s: Side, { ov: usual, over, flare }: SpanAsked): Slope {
    const { ov = usual, eave } = over?.[s] ?? {};
    const reach = this.wide[s] + ov;
    const down = this.top - this.eaves[s] - 0.05;
    return {
      reach,
      isLong: eave !== undefined,
      eave: eave ?? this.top - down / flared(this.wide[s] / reach, flare),
    };
  }

  /** How far along the ridge the roof runs toward an end, a share `k` of the way down its slopes. */
  end(e: Side, k: number): number {
    const edge = this.l / 2 + this.oz;
    const hip = this.hip[e];
    return hip === 0 ? edge : edge - this.#run[e] * (1 - Math.min(1, k / hip));
  }

  /** How high the roof is a share `k` of the way down a slope it has. */
  onSlope(s: Side, k: number): number {
    const { reach, eave } = this.slopes[s] as Slope;
    const soft = this.#soft;
    const rolled =
      soft * Math.max(0, 1 - (k * reach) / (soft * 2.6 + 0.01)) ** 2;
    return lerp(this.top, eave, flared(k, this.flare)) - rolled;
  }

  /** How high the roof is over a point of its frame. It is below the ground where there is none. */
  roofY(x: number, z: number): number {
    if (this.beneath === undefined) return this.#ownRoofY(x, z);
    const p = new Vector3(x, 0, z).applyMatrix4(this.#intoBeneath as Matrix4);
    return this.beneath.roofY(p.x, p.z) - 0.35;
  }

  #ownRoofY(x: number, z: number): number {
    const s = x < 0 ? -1 : 1;
    const a = Math.abs(z);
    const isPast = a > this.l / 2 + this.oz;
    const slope = this.slopes[s];
    if (slope === undefined) return x > -0.4 && !isPast ? this.top : -1;
    const kx = Math.abs(x) / slope.reach;
    if (kx > 1 || isPast) return -1;
    const kz = this.#downHip(z < 0 ? -1 : 1, a);
    if (kx >= kz || this.sides.length < 2) return this.onSlope(s, kx);
    const [left, right] = [this.slopes[-1] as Slope, this.slopes[1] as Slope];
    return lerp(
      this.onSlope(-1, kz),
      this.onSlope(1, kz),
      clamp((x / kz + left.reach) / (left.reach + right.reach)),
    );
  }

  /** How far down its hip a point `a` along the ridge lies. */
  #downHip(e: Side, a: number): number {
    const hip = this.hip[e];
    return hip === 0 ? 0 : (hip * (a - this.end(e, 0))) / this.#run[e];
  }

  within(x: number, z: number, margin = 0): boolean {
    return (
      x > -this.wide[-1] - margin &&
      x < this.wide[1] + margin &&
      Math.abs(z) < this.l / 2 + margin
    );
  }
}

export interface DrumAsked {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly h: number;
  readonly rise: number;
  /** How far its roof reaches, against its radius. */
  readonly spread?: number;
  /** How high its foot is. A turret is carried on a corbel, off the ground. */
  readonly from?: number;
}

/** A round tower. */
export class Drum extends Standing {
  readonly round = true;
  readonly hasOwnRoof = true;
  readonly isTower = true;
  readonly hangs: boolean;
  readonly id: string;
  readonly radius: number;
  readonly h: number;
  readonly rise: number;
  readonly top: number;
  readonly from: number;
  /** How far its roof reaches from its middle. */
  readonly reach: number;
  readonly skin = "wall";

  constructor(asked: DrumAsked) {
    super(asked.x, asked.z, new Matrix4().setPosition(asked.x, 0, asked.z));
    const { spread = 1.34, from = -1.3 } = asked;
    this.id = asked.id;
    this.radius = asked.radius;
    this.h = asked.h;
    this.rise = asked.rise;
    this.top = asked.h + asked.rise;
    this.from = from;
    this.hangs = from > -1;
    this.reach = asked.radius * spread;
  }

  /** How high the roof is a share `k` of the way out from its tip. */
  onSlope(k: number): number {
    return lerp(this.top, this.h - 0.28, flared(k, 1.32));
  }

  /** How high the roof is over a point of its frame. It is below the ground where there is none. */
  roofY(x: number, z: number): number {
    const out = Math.hypot(x, z);
    return out > this.reach ? -1 : this.onSlope(out / this.reach);
  }

  within(x: number, z: number, margin = 0): boolean {
    return Math.hypot(x, z) < this.radius + margin;
  }
}

export type Volume = Span | Drum;
