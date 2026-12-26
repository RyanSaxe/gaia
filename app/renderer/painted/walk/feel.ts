// How much of its own body an eye is shown: the steps, the breath, the strokes and the
// give of the knees. All of it lies on top of where the body really is.

import { TAU, lerp, smooth } from "@gaia/numbers";
import { PACE } from "./pace.ts";

export interface Feel {
  /** How far a step at a walk moves the eye up and down and to the side, how far a breath does, and how far the knees give for each meter a second of a landing. In meters. */
  readonly step: number;
  readonly sway: number;
  readonly breath: number;
  readonly give: number;
  /** How uneven a stroke drives, 0 to 1, how far it lifts the eye, how far the head leans and nods with it, in radians, and how high the waves lift a swimmer. */
  readonly pull: number;
  readonly heave: number;
  readonly roll: number;
  readonly nod: number;
  readonly swell: number;
}

export const NATURAL: Feel = {
  step: 0.0115,
  sway: 0.005,
  breath: 0.003,
  give: 0.019,
  pull: 0.6,
  heave: 0.075,
  roll: 0.01,
  nod: 0.00425,
  swell: 0.0235,
};
/** For whoever asks their system for less motion: the pace has weight, and nothing sways. */
export const STILL: Feel = {
  step: 0,
  sway: 0,
  breath: 0,
  give: 0,
  pull: 0,
  heave: 0,
  roll: 0,
  nod: 0,
  swell: 0,
};

/** Where the eye is, and how far the head leans over to the side and nods up, in radians. */
export interface EyeAt {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly roll: number;
  readonly nod: number;
}

/** What moves an eye. */
export interface Moving {
  readonly x: number;
  readonly z: number;
  /** Where the eye of a body that stands still would be, the give of the knees with it. */
  readonly y: number;
  readonly yaw: number;
  readonly time: number;
  /** Steps taken, strokes swum and breaths drawn. */
  readonly steps: number;
  readonly strokes: number;
  readonly breaths: number;
  /** Meters a second on foot, and from 0 to 1 how much they swim and how much they are out of breath. */
  readonly treads: number;
  readonly swims: number;
  readonly effort: number;
  /** How hard each step is felt. */
  readonly stir: number;
  readonly deep: number;
  readonly water: number | undefined;
}

/** How close the water may come to the eye. */
const BRIM = 0.07;

/** Waves that lift a swimmer, from -1 to 1. Three long ones, none a multiple of another, so they never come round again. */
const waves = (x: number, z: number, t: number): number =>
  0.5 * Math.sin(0.55 * x + 0.31 * z - 1.9 * t) +
  0.3 * Math.sin(-0.23 * x + 0.74 * z - 1.33 * t + 1.7) +
  0.2 * Math.sin(0.9 * x - 0.5 * z - 2.7 * t + 4);

export function eyeOf(at: Moving, feel: Feel): EyeAt {
  const { x, z, treads, swims, strokes, stir, deep, water } = at;
  const beat = TAU * at.steps;
  // The arm lifts the eye while it pulls, and it sinks as the glide runs out. Every other stroke is the other arm's.
  const pull = Math.sin(Math.PI * Math.min(1, (strokes % 1) / 0.62));
  const lifted = swims * (pull ** 2 - 0.35);
  const breath =
    feel.breath *
    Math.sin(TAU * at.breaths) *
    (1 + 1.5 * at.effort) *
    (1 - 0.7 * smooth(0, 1.5, treads));
  const step = feel.step * stir * (-Math.cos(beat) - 0.18 * Math.cos(2 * beat));
  const swell = feel.swell * waves(x, z, at.time) * smooth(1, 2.6, deep);
  let y = at.y + step + breath + feel.heave * lifted + swell;
  if (water !== undefined && y < water + 2 * BRIM) {
    y = water + BRIM + BRIM * Math.exp((y - water - 2 * BRIM) / BRIM);
  }
  const sway = feel.sway * stir * Math.sin(beat / 2);
  return {
    x: x + Math.cos(at.yaw) * sway,
    y,
    z: z - Math.sin(at.yaw) * sway,
    roll: swims * feel.roll * Math.sin(Math.PI * strokes),
    nod: feel.nod * lifted,
  };
}

/** How hard a step is felt at a pace, more downhill and when one is wet, and less in the water. */
export const stirOf = (
  treads: number,
  down: number,
  wet: number,
  deep: number,
): number =>
  smooth(0, 2.4, treads) *
  (1 + 0.8 * smooth(PACE.walk, PACE.run, treads)) *
  (1 + 0.4 * down + 0.3 * wet) *
  lerp(1, 0.45, smooth(0.2, 1, deep));
