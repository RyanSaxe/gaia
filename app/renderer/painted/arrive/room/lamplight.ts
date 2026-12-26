// What the lantern does to the painter's room after dark: the light by which the
// picture of the room is multiplied, and how much of it falls on the canvas.

import type { Box } from "./over.ts";
import { type Form, ROOMS } from "./form.ts";
import type { Light } from "./hours.ts";
import { PAINTED, type Shine, lightOn } from "./light.ts";

/** What the picture of a room shows, in meters from the middle of the room and from the floor, and where the lantern stands in it. */
interface Measures {
  readonly high: number;
  readonly below: number;
  readonly lantern: number;
}
export const MEASURES: Readonly<Record<Form, Measures>> = {
  wide: { high: 1.62, below: 0.413, lantern: -1.16 },
  even: { high: 1.62, below: 0.413, lantern: -0.645 },
  tall: { high: 2.8125, below: 0.219, lantern: -0.706 },
};

/** The light is a small picture. The light of the window is painted into the rooms, so it doesn't count here. */
const [WIDE, HIGH] = [104, 78];
const NO_WINDOW: Shine = {
  width: WIDE,
  height: HIGH,
  data: new Uint8Array(WIDE * HIGH * 4),
};

export interface Lamplight extends Shine {
  readonly data: Uint8ClampedArray<ArrayBuffer>;
  /** The light on the canvas, all in all. */
  readonly onCanvas: Light;
}

/** `shine` is the light of the lantern on a wall. */
export function lamplightIn(form: Form, shine: Shine, hour: number): Lamplight {
  const { high, below, lantern } = MEASURES[form];
  const shines = { window: NO_WINDOW, lantern: shine };
  const data = lightOn("lit", shines, { hour, lantern });
  const { aspect, canvas } = ROOMS[form];
  const column = (share: number): number =>
    (((share - 0.5) * aspect * high - PAINTED.x) / PAINTED.width) * WIDE;
  const row = (share: number): number =>
    (1 - (below + (1 - share) * high - PAINTED.y) / PAINTED.height) * HIGH;
  const sum = [0, 0, 0];
  let spots = 0;
  for (let y = Math.ceil(row(canvas.top)); y < row(canvas.bottom); y++) {
    for (
      let x = Math.ceil(column(canvas.left));
      x < column(canvas.right);
      x++
    ) {
      spots++;
      for (const k of [0, 1, 2]) {
        sum[k] = (sum[k] as number) + (data[(y * WIDE + x) * 4 + k] as number);
      }
    }
  }
  const mean = (k: number): number => (sum[k] as number) / spots / 255;
  const onCanvas = [mean(0), mean(1), mean(2)] as const;
  return { width: WIDE, height: HIGH, data, onCanvas };
}

/** Where something that is given in meters lies in a window which shows a room. */
export function inRoom(
  form: Form,
  room: Box,
): {
  readonly at: (x: number, y: number) => readonly [x: number, y: number];
  readonly scale: number;
} {
  const { high, below } = MEASURES[form];
  const scale = room.height / high;
  const middle = room.x + room.width / 2;
  const floor = room.y + room.height + below * scale;
  return { at: (x, y) => [middle + x * scale, floor - y * scale], scale };
}
