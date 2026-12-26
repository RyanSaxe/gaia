// Where the sun and the moon stand at an hour, and from where their light falls on the
// land and on a cloud.

import { smooth } from "./numbers.ts";
import type { Way } from "./volume.ts";

const RAD = Math.PI / 180;
/** The noon sun by which every lit side in the world is painted, so that is where the sun culminates: along x and z. */
const NOON = { x: -0.58, z: 0.52 };
const SOUTH = Math.atan2(NOON.z, NOON.x);
const CULMINATES = 13;
const HALF_DAY = 6.7;
/** The sun climbs and sinks as it does early in autumn at 43 degrees north. */
const LATITUDE = 43 * RAD;
const TILT = -7 * RAD;
/** The hour angle at which it touches the horizon. */
const SETS = Math.acos(-Math.tan(LATITUDE) * Math.tan(TILT));

/** A direction in the world: along x, up, along z. */
export type Direction = readonly [number, number, number];

/** The way every wind blows, along x and z. It carries the clouds and their shade. */
export const WIND = { x: 0.864, z: -0.503 };

const onClock = (hour: number): number => ((hour % 24) + 24) % 24;

/** The direction of the sun at an hour of the day. */
export function sunAt(hour: number): Direction {
  const angle = ((onClock(hour - CULMINATES + 12) - 12) / HALF_DAY) * SETS;
  const past = Math.sign(angle) * Math.min(Math.abs(angle), Math.PI);
  const up =
    Math.sin(LATITUDE) * Math.sin(TILT) +
    Math.cos(LATITUDE) * Math.cos(TILT) * Math.cos(past);
  const south =
    Math.sin(LATITUDE) * Math.cos(TILT) * Math.cos(past) -
    Math.cos(LATITUDE) * Math.sin(TILT);
  const west = Math.cos(TILT) * Math.sin(past);
  const azimuth = SOUTH + Math.atan2(west, south);
  const flat = Math.sqrt(Math.max(0, 1 - up * up));
  return [Math.cos(azimuth) * flat, up, Math.sin(azimuth) * flat];
}

/** The full moon follows half a day behind on the same road. */
export const moonAt = (hour: number): Direction => sunAt(hour + 12);

/** The least height that light falls from, or shadows would have no end. */
const LOWEST = 0.125;

function lifted([x, y, z]: Direction): Direction {
  if (y >= LOWEST) return [x, y, z];
  const k = Math.sqrt(1 - LOWEST * LOWEST) / Math.hypot(x, z);
  return [x * k, LOWEST, z * k];
}

/** The light that falls on the land. */
export interface LightFall {
  /** Where it comes from. */
  readonly from: Direction;
  readonly sun: Direction;
  readonly moon: Direction;
  /** How strong each shines, 0 to 1. */
  readonly sunlight: number;
  readonly moonlight: number;
  /** How plainly things throw a shadow. */
  readonly cast: number;
}

/**
 * Sun and moon never light the land together: the sun has gone before the moon takes
 * over, and in that blue quarter of an hour nothing casts a shadow, so the light can
 * change hands without anyone seeing it.
 */
export function lightAt(hour: number): LightFall {
  const sun = sunAt(hour);
  const moon = moonAt(hour);
  const sunlight = smooth(-0.06, 0.075, sun[1]);
  const moonlight = smooth(-0.065, -0.24, sun[1]) * smooth(0.02, 0.16, moon[1]);
  const isDay = sunlight > 0 || sun[1] > moon[1];
  return {
    from: lifted(isDay ? sun : moon),
    sun,
    moon,
    sunlight,
    moonlight,
    cast: Math.max(sunlight, moonlight),
  };
}

/** What lights the clouds. */
export interface CloudLight {
  /** Where it stands on the road that sun and moon both travel, as the hour at which the sun is there. So what is known of a cloud's light by hour serves for day and night. */
  readonly hour: number;
  readonly strength: number;
}

/** What lights the clouds at an hour: the sun, or the moon once it has gone, and between them nothing but the sky. */
export function cloudLightAt(hour: number): CloudLight {
  const now = onClock(hour);
  const [, sun] = sunAt(now);
  const [, moon] = sunAt(now + 12);
  const bySun = smooth(-0.1, 0, sun);
  if (bySun > 0) return { hour: now, strength: bySun };
  const byMoon = smooth(-0.14, -0.26, sun) * smooth(0, 0.12, moon);
  return { hour: onClock(now + 12), strength: 0.95 * byMoon };
}

/**
 * The way toward a light, seen from a cloud that stands at `azimuth` and
 * `elevation`. A painter helps a little: light flat behind his own back comes
 * from the side, near the sun the side that faces it is favored, and a high sun
 * stands a little before the cloud, never behind it.
 */
export function wayToward(
  light: Direction,
  azimuth: number,
  elevation: number,
): Way {
  const [lx, ly, lz] = light;
  const flat = Math.hypot(lx, lz);
  const turned = Math.atan2(lz, lx) - azimuth;
  const off = Math.atan2(Math.sin(turned), Math.cos(turned));
  const side = Math.abs(off);
  const held =
    Math.sign(off || 1) * (side < 1.75 ? side : 1.75 + (side - 1.75) * 0.25);
  const right = Math.sin(held) * flat;
  const ahead = Math.cos(held) * flat;
  const f = ahead - smooth(0.3, 0.62, ly) * (Math.max(0, ahead) + 0.3);
  const away = f * Math.cos(elevation) + ly * Math.sin(elevation);
  const up = ly * Math.cos(elevation) - f * Math.sin(elevation);
  const across = Math.hypot(right, up) || 1;
  const help = 0.9 * smooth(0.35, 0.95, away);
  const x = right + (help * right) / across;
  const z = up + (help * up) / across;
  const l = Math.hypot(x, away, z);
  return [x / l, away / l, z / l];
}
