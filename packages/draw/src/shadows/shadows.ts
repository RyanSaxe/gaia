// The shadows that things throw, while somebody walks and the sun goes on. No picture
// waits for a whole map, and no shadow ever jumps:
//
//   Whoever comes near the edge of a square finds the map of the next one ready. It is
//   made for the same sun as the one in front, so both say the same and nobody sees
//   which one is read. The map of the square that was left stays behind it, whole, for
//   whoever turns back.
//
//   When the sun has moved on, a new map of the same square is made, and the light
//   turns from the old one to the new.
//
// A map covers more than anybody sees by it, so it may stay in front for a while after
// its square was left. Only a leap of the eye or of the sun has its map made at once.

import { type Vec3, clamp, dot, length, sub } from "@gaia/numbers";
import type { Program } from "../gl/program.ts";
import type { Lighting, ShadowValues } from "../light/light.ts";
import type { LightValues } from "../view/frame.ts";
import { type Casters, ShadowMaps } from "./maps.ts";
import { GRID, type Spot, type Square, shadedUnder } from "./view.ts";

/** A new map is made when the sun has moved so far, as the cosine of 0.3 degrees. */
const TURNED = Math.cos((0.3 * Math.PI) / 180);
/** From one picture to the next it only moves farther than this when the clock was set. */
const LEAP = Math.PI / 180;
/** Seconds in which the light turns to a new map. */
const TURN = 1.1;
/** Below this nothing casts a shadow that could be seen. */
const FAINT = 0.001;
/** Meters from the middle of a square from which on the next one is made ready. */
const EARLY = 2.5;
/** Meters from its middle up to which a map holds all that is seen by it. */
const LEASH = 20;
const SLICES = 12;
/** A sun that hurries can't wait for so many. */
const HURRIED_SLICES = 3;

type Back =
  | { readonly is: "idle" }
  /** `parts` slices of it are made, the first `part` so far. When it is whole the light turns to it, or it waits. */
  | {
      readonly is: "making";
      readonly spot: Spot;
      readonly part: number;
      readonly parts: number;
      readonly next: "ready" | "turning";
    }
  | { readonly is: "ready"; readonly spot: Spot }
  | { readonly is: "turning"; readonly spot: Spot; readonly done: number };

const IDLE: Back = { is: "idle" };

/** How a picture is shaded. */
export interface Shading {
  readonly values: ShadowValues;
  /** Meters from the eye up to which a shadow may lie on something. */
  readonly shaded: number;
}

const squareOf = ([x, , z]: Vec3): Square => [
  Math.round(x / GRID) * GRID,
  Math.round(z / GRID) * GRID,
];
const isSquare = (a: Square, b: Square): boolean =>
  a[0] === b[0] && a[1] === b[1];
const isSun = (a: Vec3, b: Vec3): boolean => dot(a, b) >= TURNED;
const isSpot = (a: Spot, b: Spot): boolean =>
  isSquare(a.square, b.square) && isSun(a.sun, b.sun);

/** Meters from the eye to the middle of a square, along the farther of both ways. */
const awayFrom = ([x, z]: Square, eye: Vec3): number =>
  Math.max(Math.abs(eye[0] - x), Math.abs(eye[2] - z));

/** The square that whoever leaves this one steps into next, once they are on their way. The edge that is nearer is crossed first, near a corner too. */
function nextSquare([x, z]: Square, eye: Vec3): Square | undefined {
  const [dx, dz] = [eye[0] - x, eye[2] - z];
  if (Math.max(Math.abs(dx), Math.abs(dz)) <= EARLY) return undefined;
  return Math.abs(dx) >= Math.abs(dz)
    ? [x + Math.sign(dx) * GRID, z]
    : [x, z + Math.sign(dz) * GRID];
}

export class Shadows {
  readonly programs: readonly Program[];
  readonly #maps: ShadowMaps;
  #front: Spot | undefined;
  #back: Back = IDLE;
  /** The sun of the last picture. */
  #sun: Vec3 | undefined;
  #isHurried = false;

  constructor(gl: WebGL2RenderingContext, casters: Casters) {
    this.#maps = new ShadowMaps(gl, casters);
    this.programs = this.#maps.programs;
  }

  /** Other things throw them from now on, so all are made anew. */
  forget(): void {
    this.#front = undefined;
    this.#back = IDLE;
  }

  /** Once for each picture of a walk, `seconds` after the last. It may draw a slice of a map, so it comes before the film. */
  step(eye: Vec3, lighting: Lighting, seconds: number): Shading {
    const { from: sun, cast } = lighting.fall;
    const hasLeapt =
      this.#sun !== undefined &&
      length(sub(sun, this.#sun)) > LEAP &&
      cast > FAINT;
    this.#sun = sun;
    const goal = { square: squareOf(eye), sun };
    const front = this.#front;
    const light = this.#lightOf(lighting);
    if (
      front === undefined ||
      hasLeapt ||
      awayFrom(front.square, eye) > LEASH
    ) {
      this.#leapTo(goal, light);
    } else {
      this.#goOn(front, { goal, eye, seconds, light, isLit: cast > FAINT });
    }
    return this.#shading(sun);
  }

  /**
   * Makes the shadows of a place ready, a slice a call, while nobody sees it: those of a
   * far one before somebody steps there, or those where somebody stands behind a
   * painting while the sun goes on. True once they are, and the next `step` there only
   * takes them.
   */
  approach(eye: Vec3, lighting: Lighting): boolean {
    const goal = { square: squareOf(eye), sun: lighting.fall.from };
    if (this.#back.is === "turning") this.#swap(this.#back.spot);
    if (this.#front && isSpot(this.#front, goal)) return true;
    return this.#makeReady(goal, this.#lightOf(lighting));
  }

  #shading(sun: Vec3): Shading {
    this.#maps.bind();
    const turn = this.#back.is === "turning" ? this.#back.done : 0;
    return { values: this.#maps.valuesAt(turn), shaded: shadedUnder(sun) };
  }

  #lightOf({ values }: Lighting): LightValues {
    return { ...values, ...this.#maps.valuesAt(0) };
  }

  #swap(spot: Spot): void {
    const last = this.#front;
    this.#maps.swap();
    this.#front = spot;
    this.#back = last ? { is: "ready", spot: last } : IDLE;
  }

  #leapTo(goal: Spot, light: LightValues): void {
    const back = this.#back;
    if (back.is === "ready" && isSpot(back.spot, goal)) {
      this.#swap(back.spot);
      return;
    }
    this.#maps.make(goal, [0, 1], light);
    this.#swap(goal);
  }

  /** Makes one slice for a spot and says whether its map is whole. */
  #makeReady(spot: Spot, light: LightValues): boolean {
    const back = this.#back;
    if (back.is === "ready" && isSpot(back.spot, spot)) return true;
    const isOn =
      back.is === "making" && back.next === "ready" && isSpot(back.spot, spot);
    this.#makeSlice(
      isOn
        ? back
        : { is: "making", spot, part: 0, parts: SLICES, next: "ready" },
      light,
    );
    return false;
  }

  #makeSlice(
    { spot, part, parts, next }: Extract<Back, { is: "making" }>,
    light: LightValues,
  ): void {
    this.#maps.make(spot, [part, parts], light);
    if (part + 1 < parts) {
      this.#back = { is: "making", spot, part: part + 1, parts, next };
    } else {
      this.#back =
        next === "ready" ? { is: next, spot } : { is: next, spot, done: 0 };
    }
  }

  #goOn(front: Spot, picture: Picture): void {
    const { goal, eye, light, isLit } = picture;
    const back = this.#back;
    if (back.is === "turning") {
      this.#turnOn(back, front, picture);
      return;
    }
    if (!isSquare(goal.square, front.square)) {
      const spot = { square: goal.square, sun: front.sun };
      if (this.#makeReady(spot, light)) this.#swap(spot);
      return;
    }
    if (isLit && !isSun(front.sun, goal.sun)) {
      this.#follow(goal, light);
      return;
    }
    const square = nextSquare(front.square, eye);
    if (square) this.#makeReady({ square, sun: front.sun }, light);
  }

  /** Makes the map of the sun as it stands now, to which the light then turns. */
  #follow(goal: Spot, light: LightValues): void {
    const back = this.#back;
    if (back.is === "ready" && isSpot(back.spot, goal)) {
      // It was made while nobody looked, so nobody sees the light move.
      this.#swap(back.spot);
      return;
    }
    const isOn = back.is === "making" && back.next === "turning";
    const parts = this.#isHurried ? HURRIED_SLICES : SLICES;
    this.#makeSlice(
      isOn
        ? back
        : { is: "making", spot: goal, part: 0, parts, next: "turning" },
      light,
    );
  }

  /** The farther the sun has gone on, and once the square is left, the quicker the light turns. */
  #turnOn(
    { spot, done }: Extract<Back, { is: "turning" }>,
    front: Spot,
    { goal, seconds }: Picture,
  ): void {
    const late = Math.acos(clamp(dot(spot.sun, goal.sun), -1, 1));
    const isLeft = !isSquare(goal.square, front.square);
    const haste = clamp(late / 0.02, isLeft ? 2 : 1, 7);
    const now = done + (seconds / TURN) * haste;
    if (now < 1) {
      this.#back = { is: "turning", spot, done: now };
      return;
    }
    this.#isHurried = haste > 2;
    this.#swap(spot);
  }

  drop(): void {
    this.#maps.drop();
  }
}

/** What a picture of a walk asks of the shadows. */
interface Picture {
  readonly goal: Spot;
  readonly eye: Vec3;
  readonly seconds: number;
  readonly light: LightValues;
  /** Whether anything throws a shadow. */
  readonly isLit: boolean;
}
