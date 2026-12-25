// Where the sun stands at an hour, and from where its light falls on a cloud.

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
type Direction = readonly [number, number, number];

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
