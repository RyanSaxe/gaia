import { describe, expect, it } from "vitest";
import {
  AHEAD,
  type Furniture,
  type Ground,
  LEVEL,
  MAPS,
  type Spot,
  WOOD,
  type Window,
  fit,
  furniture,
  mapFor,
  roomFor,
} from "./furniture.ts";

const LENS = Math.tan((17 * Math.PI) / 180);
/** The note's own form. */
const NOTE = 834 / 288;

const windowOf = (width: number, height: number): Window => ({
  width,
  height,
  lens: LENS,
});
/** Every shape between a small window and a very wide screen. */
const WINDOWS: Window[] = [];
for (let w = 320; w <= 2600; w = Math.round(w * 1.2)) {
  for (let h = 320; h <= 1500; h = Math.round(h * 1.2)) {
    if (w / h > 0.42 && w / h < 2.6) WINDOWS.push(windowOf(w, h));
  }
}
const GROUNDS: Readonly<Record<string, Ground>> = {
  level: LEVEL,
  falling: { ...LEVEL, pitch: -0.1, drop: (_, z) => 1.7 + z * 0.2 },
  rising: { ...LEVEL, pitch: 0.05, drop: (_, z) => 1.7 - z * 0.12 },
  lake: { pitch: 0, drop: () => 1.5, isWet: () => true },
};

/** A rectangle on the screen in pixels. */
interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}
/** How many pixels lie between two boxes, less than 0 if they meet. */
const between = (a: Box, b: Box): number =>
  Math.max(
    a.left - b.right,
    b.left - a.right,
    a.top - b.bottom,
    b.top - a.bottom,
  );

interface Seen {
  readonly name: string;
  readonly window: Window;
  readonly is: Furniture;
  readonly picture: Box;
  readonly frame: Box;
  readonly ledge: Box;
  /** The small picture with its frame, as it leans and as it comes up to a pointer. */
  readonly small: Box;
  readonly raised: Box;
  readonly feet: readonly { readonly x: number; readonly y: number }[];
}

function look(
  window: Window,
  ground: Ground,
  { form, small }: { readonly form: number; readonly small: number },
  name = "",
): Seen {
  const is = furniture({ window, ground, form, small, note: NOTE });
  const { width, height } = window;
  const meter = height / (2 * AHEAD * LENS);
  const onScreen = ([x, y, z]: Spot): { x: number; y: number } => {
    const near = (meter * AHEAD) / (AHEAD + z);
    return { x: width / 2 + x * near, y: height / 2 - y * near };
  };
  const boxOf = (spots: readonly Spot[]): Box => {
    const seen = spots.map(onScreen);
    const [xs, ys] = [seen.map((p) => p.x), seen.map((p) => p.y)];
    return {
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
    };
  };
  const { x, half, top, bottom } = is.hung;
  const around = (more: number): Box =>
    boxOf([
      [x - half - more, top + more, 0],
      [x + half + more, bottom - more, 0],
    ]);
  const plank = is.before.at(-1);
  if (plank === undefined || is.small === undefined) {
    throw new Error("The easel has no ledge, or nothing leans beside it.");
  }
  const edge = 0.0085;
  const smallAt = (rise: number): Box =>
    boxOf(
      (is.small?.corners ?? []).map(([cx, cy, cz], i) => [
        cx + (i % 3 === 0 ? -edge : edge),
        cy + (i < 2 ? edge : -edge) + rise,
        cz - 2.5 * rise,
      ]),
    );
  return {
    name: `${name}, ${width} x ${height}`,
    window,
    is,
    picture: around(0),
    frame: around(WOOD.frame),
    ledge: boxOf([
      [plank.from[0], plank.from[1] + plank.half, 0],
      [plank.to[0], plank.to[1] - plank.half, 0],
    ]),
    small: smallAt(0),
    raised: smallAt(is.rise),
    feet: is.feet.map((f) => onScreen(f.at)),
  };
}

/** What can hang there, each with what leans beside it then. */
function hangings(
  window: Window,
): Record<string, { form: number; small: number }> {
  const { board } = roomFor(window);
  const form = board.width / board.height;
  const map = MAPS[mapFor({ board })];
  return {
    map: { form: map, small: Math.max(form, MAPS.tall) },
    board: { form, small: map },
  };
}
const EVERYTHING = WINDOWS.flatMap((window) =>
  Object.entries(GROUNDS).flatMap(([on, ground]) =>
    Object.entries(hangings(window)).map(([what, forms]) =>
      look(window, ground, forms, `${what}, ${on}`),
    ),
  ),
);

describe("in a window of any shape", () => {
  it("the small picture has air around it, also when it comes up to a pointer", () => {
    for (const { name, small, raised, picture, frame, ledge } of EVERYTHING) {
      for (const other of [picture, frame, ledge]) {
        expect(between(small, other), name).toBeGreaterThanOrEqual(4);
        expect(between(raised, other), name).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("everything is in the window, and the front feet stand under the ledge", () => {
    for (const { name, window, frame, small, ledge, feet } of EVERYTHING) {
      expect(frame.left, name).toBeGreaterThanOrEqual(2);
      expect(frame.right, name).toBeLessThanOrEqual(window.width - 2);
      expect(small.left, name).toBeGreaterThanOrEqual(2);
      expect(small.bottom, name).toBeLessThanOrEqual(window.height);
      for (const { x, y } of feet.slice(0, 2)) {
        expect(x > 0 && x < window.width, name).toBe(true);
        expect(y > ledge.bottom + 4 && y < window.height, name).toBe(true);
      }
    }
  });

  it("a finger can touch the small picture, and the board one came from has room over the frame", () => {
    for (const { name, small, is } of EVERYTHING) {
      expect(small.right - small.left, name).toBeGreaterThanOrEqual(44);
      expect(small.bottom - small.top, name).toBeGreaterThanOrEqual(40);
      const { board, frame } = is.room;
      expect(board.y - frame, name).toBeGreaterThanOrEqual(33.5);
    }
  });
});

it("the easel stays where it is, whatever hangs on it", () => {
  for (const window of WINDOWS) {
    const { map, board } = hangings(window);
    if (map === undefined || board === undefined) throw new Error("Nothing.");
    const [a, b] = [look(window, LEVEL, map), look(window, LEVEL, board)];
    for (const side of ["left", "right", "top", "bottom"] as const) {
      expect(a.ledge[side], a.name).toBeCloseTo(b.ledge[side], 6);
    }
    expect(a.picture.bottom, a.name).toBeCloseTo(b.picture.bottom, 6);
  }
});

it("a map and a board have the very same form on a usual wide screen, so nothing moves when they change places", () => {
  for (const [width, height] of [
    [1280, 720],
    [1512, 860],
    [2560, 1080],
  ] as const) {
    const { board } = roomFor(windowOf(width, height));
    const map = fit(board, MAPS.wide);
    expect(map.width).toBeCloseTo(board.width, 6);
    expect(map.height).toBeCloseTo(board.height, 6);
  }
});
