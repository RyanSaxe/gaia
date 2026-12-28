// What a hand does on the board besides letters: a small mark, a line, and a place
// wiped with the palm. Everything is laid in thin hairs that skip, like the
// letterer's.

import { drawsFrom } from "@gaia/numbers";
import { type Context, type Sheet, density, sheetOf } from "./sheet.ts";

export const AMBER = "#d6a65a";
const DUST = "#e9dfc6";
const BOARD = "#1d383e";

type Point = readonly [x: number, y: number];

export interface Stroke {
  readonly wide: number;
  readonly color: string;
  readonly seed: number;
  readonly press: number;
  /** How little it thins where the hand sets down and lifts. */
  readonly blunt?: number;
}

/** One stroke of chalk through some points. It skips here and there. */
export function stroke(
  g: Context,
  points: readonly Point[],
  { wide, color, seed, press, blunt = 0.45 }: Stroke,
): void {
  const draw = drawsFrom(seed);
  const hairs = Math.max(3, Math.round(wide * 2.2));
  const n = points.length;
  g.save();
  g.strokeStyle = color;
  g.lineCap = "round";
  g.lineWidth = Math.max(0.5, (wide / hairs) * 1.5);
  for (let h = 0; h < hairs; h++) {
    const off = ((h + 0.5) / hairs - 0.5) * wide;
    const own = 0.62 + draw() * 0.38;
    const skips = 0.06 + Math.abs(off / wide) * 0.4;
    const first = Math.max(1, Math.ceil(draw() * Math.min(3, n * 0.16)));
    const last = n - draw() * Math.min(3, n * 0.16);
    for (let i = first; i < n && i <= last; i++) {
      if (draw() < skips) continue;
      const t = i / n;
      const thin = Math.min(1, blunt + Math.min(t, 1 - t) * 20 * blunt);
      g.globalAlpha = press * own * (0.7 + draw() * 0.3);
      lineBeside(g, points[i - 1] as Point, points[i] as Point, off * thin);
    }
  }
  g.restore();
}

/** A straight line beside the one between two points. */
function lineBeside(
  g: Context,
  [ax, ay]: Point,
  [bx, by]: Point,
  off: number,
): void {
  const long = Math.hypot(bx - ax, by - ay) || 1;
  const x = (-(by - ay) / long) * off;
  const y = ((bx - ax) / long) * off;
  g.beginPath();
  g.moveTo(ax + x, ay + y);
  g.lineTo(bx + x, by + y);
  g.stroke();
}

/** Points along a straight line, `n` steps from one end to the other. */
const walk = ([ax, ay]: Point, [bx, by]: Point, n: number): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => [
    ax + ((bx - ax) * i) / n,
    ay + ((by - ay) * i) / n,
  ]);
const partWay = ([ax, ay]: Point, [bx, by]: Point, t: number): Point => [
  ax + (bx - ax) * t,
  ay + (by - ay) * t,
];

/** The small mark: a square on its corner, `size` from corner to corner, rubbed full with the side of the chalk. */
export function gem(
  size: number,
  seed: number,
  dense: number,
): { readonly element: HTMLCanvasElement; readonly half: number } {
  const box = size + 4;
  const { canvas, g } = sheetOf(box, box, dense);
  const draw = drawsFrom(seed);
  const [middle, half] = [box / 2, size / 2];
  const near = (x: number, y: number): Point => [
    middle + x + (draw() - 0.5) * size * 0.07,
    middle + y + (draw() - 0.5) * size * 0.07,
  ];
  const top = near(0, -half);
  const right = near(half, 0);
  const bottom = near(0, half);
  const left = near(-half, 0);
  const corners = [top, right, bottom, left];
  g.save();
  g.beginPath();
  for (const corner of corners) g.lineTo(...corner);
  g.closePath();
  g.clip();
  g.globalAlpha = 0.5;
  g.fillStyle = AMBER;
  g.fillRect(0, 0, box, box);
  g.globalAlpha = 1;
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const rub = walk(partWay(left, top, t), partWay(bottom, right, t), 7);
    const wide = size * 0.17;
    stroke(g, rub, { wide, color: AMBER, seed: seed + i, press: 0.8 });
  }
  g.restore();
  corners.forEach((corner, i) => {
    const edge = walk(corner, corners[(i + 1) % 4] as Point, 6);
    const own = seed + 20 + i;
    stroke(g, edge, { wide: 0.9, color: AMBER, seed: own, press: 0.75 });
  });
  return { element: canvas, half: middle };
}

const lines = new Map<string, string>();
/** A long thin line as a background that repeats: a function may be as long as it likes. */
export function lineTile(color: string, dense: number): string {
  const key = `${color} ${dense}`;
  const known = lines.get(key);
  if (known !== undefined) return known;
  const { canvas, g } = sheetOf(4, 220, dense);
  const points = Array.from({ length: 112 }, (_, i): Point => [
    2 + Math.sin((i / 110) * Math.PI * 4) * 0.25,
    i * 2 - 1,
  ]);
  stroke(g, points, { wide: 1.1, color, seed: 5, press: 0.75 });
  const tile = `url(${canvas.toDataURL()}) 0 0/4px 220px repeat-y`;
  lines.set(key, tile);
  return tile;
}

/** A soft round spot. */
function dab(
  g: Context,
  [x, y]: Point,
  size: number,
  color: string,
  alpha: number,
): void {
  g.save();
  g.translate(x, y);
  g.scale(1.25, 1);
  const spot = g.createRadialGradient(0, 0, 0, 0, 0, size);
  spot.addColorStop(0, color);
  spot.addColorStop(0.5, color);
  spot.addColorStop(1, `${color}00`);
  g.globalAlpha = alpha;
  g.fillStyle = spot;
  g.fillRect(-size, -size, 2 * size, 2 * size);
  g.restore();
}

/** How far the wiping goes beyond the place itself. */
const BEYOND = 46;
/** The bow of one pass of the hand, from 0 to 1. */
type Bow = (t: number) => Point;

/** A place wiped with the palm in a few broad bows to and fro. The old chalk is gone from it and lies as a milky haze in the bows, thickest where the hand turned. The place itself begins at `x`, `y` in the picture. */
export function wiped(
  width: number,
  height: number,
  seed: number,
  dense: number,
): {
  readonly element: HTMLCanvasElement;
  readonly x: number;
  readonly y: number;
} {
  const above = Math.round(height * 0.6);
  const { canvas, g } = sheetOf(width + 2 * BEYOND, height + 2 * above, dense);
  const draw = drawsFrom(seed);
  const half = (height / 3) * 0.72;
  const bows = [0, 1, 2].map((i): Bow => {
    const y = above + (height * (i + 0.5)) / 3;
    const from = BEYOND - 12 - draw() * 14;
    const to = BEYOND + width + 8 + draw() * 26;
    const bend = height * (0.1 + draw() * 0.12) * (i % 2 === 1 ? 1 : -1);
    const tilt = (draw() - 0.62) * height * 0.3;
    return (t) => [
      from + (to - from) * t,
      y + Math.sin(t * Math.PI) * bend + (t - 0.5) * tilt,
    ];
  });
  const dabs = Math.ceil(width / 6);
  for (const bow of bows) {
    for (let i = 0; i <= dabs; i++) {
      dab(g, bow(i / dabs), half * (1.35 + draw() * 0.2), BOARD, 0.4);
    }
  }
  for (const bow of bows) {
    wipeDust(g, bow, { width, half, seed }, draw);
    for (const t of [0.02, 0.98]) turnDust(g, bow(t), half, draw);
  }
  return { element: canvas, x: BEYOND, y: above };
}

/** The streaks of dust that the palm leaves along its bow. */
function wipeDust(
  g: Context,
  bow: Bow,
  {
    width,
    half,
    seed,
  }: { readonly width: number; readonly half: number; readonly seed: number },
  draw: () => number,
): void {
  for (let j = 0; j < 15; j++) {
    const off = ((j + draw()) / 15 - 0.5) * half * 2.1;
    const from = draw() * draw() * 0.5;
    const to = 1 - draw() * draw() * 0.45;
    const n = Math.max(6, Math.round((width * (to - from)) / 7));
    const points = Array.from({ length: n + 1 }, (_, i): Point => {
      const [x, y] = bow(from + ((to - from) * i) / n);
      return [x, y + off];
    });
    stroke(g, points, {
      wide: 1.5 + draw() * 3.2,
      color: DUST,
      seed: seed + j * 7,
      press: 0.035 + draw() * 0.05,
    });
  }
}
/** The dust that stays where the hand turned. */
function turnDust(
  g: Context,
  [x, y]: Point,
  half: number,
  draw: () => number,
): void {
  for (let k = 0; k < 5; k++) {
    const at: Point = [x + (draw() - 0.5) * 16, y + (draw() - 0.5) * half];
    dab(g, at, half * (0.6 + draw() * 0.5), DUST, 0.03);
  }
}

/** While one waits, a line that a hand slowly draws along from `x`, `y`. What comes quickly is there before it begins, and what takes long finds it standing there. */
export function waitingLine(
  parent: HTMLElement,
  [x, y]: Point,
  long: number,
  delay = 400,
): HTMLCanvasElement {
  const { canvas, g }: Sheet = sheetOf(long, 12, density());
  const n = Math.ceil(long / 6);
  const points = Array.from({ length: n + 1 }, (_, i): Point => [
    (long * i) / n,
    6 + Math.sin(i / 7) * 1.4 + Math.sin(i / 2.3) * 0.4,
  ]);
  stroke(g, points, { wide: 2.4, color: DUST, seed: 11, press: 0.6 });
  Object.assign(canvas.style, {
    position: "absolute",
    left: `${x}px`,
    top: `${y - 6}px`,
  });
  parent.append(canvas);
  canvas.animate(
    [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }],
    {
      delay,
      duration: 12_000,
      easing: "cubic-bezier(.15,.55,.4,1)",
      fill: "backwards",
    },
  );
  return canvas;
}
