// The ramps of a country as they look at an hour. The hour stains every ramp the same
// way: its lights lean toward the sun's color and its shades toward the sky's.

import { clamp, lerp } from "@gaia/numbers";
import { type Colors, brightness, joined, partsOf } from "./colors.ts";
import { type Country, PALETTES } from "./countries.ts";
import { RAMPS, type Ramp, type Ramps } from "./country.ts";
import { passingAt } from "./day.ts";
import { dryOf, failedOf } from "./dry.ts";
import { type Hour, lookOf } from "./hours.ts";
import type { Rgb } from "./airs.ts";

/** How the land of a country does. Shaders count them in this order. */
export const STATES = ["green", "dry", "failed"] as const;
export type State = (typeof STATES)[number];

const IN_STATE: Readonly<Record<State, (ramps: Ramps) => Ramps>> = {
  green: (ramps) => ramps,
  dry: dryOf,
  failed: failedOf,
};

/** How much of the late sun a country takes. One that is honey already takes less, or wall, ivy and grass all turn one orange. */
const RIPE: Partial<Readonly<Record<Country, number>>> = { hill: 0.45 };

/** By night no color goes down to black: the light of the darkest ones is held near `least`, and they keep their hue. */
function held(parts: readonly number[], least: number): readonly number[] {
  const light = brightness(parts);
  return parts.map(
    (v) => (v * (light + least + Math.hypot(light - least, 8))) / (2 * light),
  );
}

function stained(colors: Colors, hour: Hour, by: number): Colors {
  const { cool, warm, least } = lookOf(hour);
  return colors.map((color, i) => {
    const share = Math.min(1, i / 4);
    const parts = partsOf(color).map(
      (v, k) =>
        v * lerp(1, lerp(cool[k] as number, warm[k] as number, share), by),
    );
    return joined(least === undefined ? parts : held(parts, least));
  });
}

/** The ramps of a country as they look at a settled hour. */
export function rampsAt(
  country: Country,
  hour: Hour,
  state: State = "green",
): Ramps {
  const ramps = IN_STATE[state](PALETTES[country]);
  const { shining } = lookOf(hour);
  const by = hour === "late" ? (RIPE[country] ?? 1) : 1;
  return Object.fromEntries(
    RAMPS.map((name) => [
      name,
      shining?.[name] ?? stained(ramps[name], hour, by),
    ]),
  ) as Ramps;
}

/** Steps of a ramp in a table. */
export const STEPS = 64;
/** The bytes of a table: for each ramp a row of `STEPS` colors as red, green, blue and 255. */
export const TABLE_BYTES = STEPS * RAMPS.length * 4;

function tableOf(ramps: Ramps): Uint8Array {
  const table = new Uint8Array(TABLE_BYTES);
  for (const [row, name] of RAMPS.entries()) {
    const stops = ramps[name].map(partsOf);
    for (let i = 0; i < STEPS; i++) {
      const t = (i / (STEPS - 1)) * (stops.length - 1);
      const j = Math.min(stops.length - 2, Math.floor(t));
      const [from, to] = [stops[j] as Rgb, stops[j + 1] as Rgb];
      const at = (row * STEPS + i) * 4;
      for (const k of [0, 1, 2] as const) {
        table[at + k] = lerp(from[k], to[k], t - j);
      }
      table[at + 3] = 255;
    }
  }
  return table;
}

const settled = new Map<string, Uint8Array>();
function settledTable(country: Country, state: State, hour: Hour): Uint8Array {
  const key = `${country} ${state} ${hour}`;
  const had = settled.get(key);
  if (had) return had;
  const table = tableOf(rampsAt(country, hour, state));
  settled.set(key, table);
  return table;
}

/** Writes a country's ramps at any time of day into a table, and says whether they differ from what stood there. */
export function writeRamps(
  into: Uint8Array,
  country: Country,
  state: State,
  clock: number,
): boolean {
  const { from, to, share } = passingAt(clock);
  const a = settledTable(country, state, from);
  const b = settledTable(country, state, to);
  // In whole numbers, so a table changes by whole steps and every machine takes the same.
  const k = Math.round(share * 4096);
  let isNew = false;
  for (let i = 0; i < into.length; i++) {
    const had = a[i] as number;
    const v = had + ((((b[i] as number) - had) * k + 2048) >> 12);
    if (into[i] === v) continue;
    into[i] = v;
    isNew = true;
  }
  return isNew;
}

const ROWS = new Map(RAMPS.map((name, row) => [name, row]));

/** One color of a table, by its ramp and how light it is there, 0 to 1. */
export function colorIn(table: Uint8Array, ramp: Ramp, tone: number): Rgb {
  const row = ROWS.get(ramp) as number;
  const at = (row * STEPS + Math.round(clamp(tone) * (STEPS - 1))) * 4;
  const part = (k: number): number => (table[at + k] as number) / 255;
  return [part(0), part(1), part(2)];
}
