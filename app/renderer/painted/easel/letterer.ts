// The letterer's brush: a small round sable. Each name is painted stroke by
// stroke, and no letter looks the same twice in a row. The strokes of every letter
// stand in `letterer.json`.

import { drawsFrom } from "@gaia/numbers";
import strokes from "./letterer.json";

/** A place the brush passes and how hard it is pressed there. Lengths are in heights of an x, up from the baseline. */
type Pass = readonly [x: number, y: number, press: number];
/** One way to write a letter: its width and its strokes. */
type Form = readonly [width: number, strokes: readonly (readonly Pass[])[]];

const FORMS = strokes as unknown as Readonly<Record<string, readonly Form[]>>;
const WIDE = /[\u1100-\uffff]|[\u{10000}-\u{3ffff}]/u;
/** Signs that stand closer to the letter before them. */
const isTight = (sign: string): boolean => "./-".includes(sign);

const SPACE = 0.45;
const GAP = 0.25;
/** Places that a stroke passes between two of its own. */
const FINE = 14;
/** Places at which the hairs of a brush change how much paint they hold. */
const CHANGES = 12;

interface Letter {
  readonly x: number;
  readonly strokes: readonly (readonly Pass[])[];
  /** A sign that the letterer never drew. It is written in the computer's own letters: a dash would be a lie. */
  readonly unknown?: string;
}
interface Line {
  readonly letters: readonly Letter[];
  readonly width: number;
}
/** A picture of a name, white where there is paint, whose line begins at `x`, `y` in it. */
export interface Lettering {
  readonly canvas: OffscreenCanvas;
  readonly x: number;
  readonly y: number;
  readonly width: number;
}

/** A normally distributed number. */
const bell = (draw: () => number): number =>
  Math.sqrt(-2 * Math.log(1 - draw())) * Math.cos(2 * Math.PI * draw());

/** A value between some known ones. */
function between(
  x: number,
  xs: readonly number[],
  ys: readonly number[],
): number {
  const i = xs.findIndex((at) => x <= at);
  if (i === 0) return ys[0] as number;
  if (i < 0) return ys.at(-1) as number;
  const [a, b] = [xs[i - 1] as number, xs[i] as number];
  const [from, to] = [ys[i - 1] as number, ys[i] as number];
  return from + ((to - from) * (x - a)) / (b - a);
}

const mapPass = (map: (k: 0 | 1 | 2) => number): Pass => [
  map(0),
  map(1),
  map(2),
];
/** One curve through all places of a stroke. */
function curveThrough(stroke: readonly Pass[]): Pass[] {
  const [first, second] = stroke as [Pass, Pass];
  const [last, before] = [stroke.at(-1) as Pass, stroke.at(-2) as Pass];
  if (stroke.length === 2) {
    return Array.from({ length: FINE }, (_, i) =>
      mapPass((k) => first[k] + ((second[k] - first[k]) * i) / (FINE - 1)),
    );
  }
  const all = [
    mapPass((k) => 2 * first[k] - second[k]),
    ...stroke,
    mapPass((k) => 2 * last[k] - before[k]),
  ];
  const curve = stroke.slice(0, -1).flatMap((_, i) => {
    const [a, b, c, d] = all.slice(i, i + 4) as [Pass, Pass, Pass, Pass];
    return Array.from({ length: FINE }, (__, j) => {
      const t = j / FINE;
      const [t2, t3] = [t * t, t * t * t];
      return mapPass(
        (k) =>
          (2 * t3 - 3 * t2 + 1) * b[k] +
          (t3 - 2 * t2 + t) * (c[k] - a[k]) * 0.46 +
          (-2 * t3 + 3 * t2) * c[k] +
          (t3 - t2) * (d[k] - b[k]) * 0.46,
      );
    });
  });
  return [...curve, last];
}

/** All forms of a letter, or of the letter without its accent. */
const formsOf = (sign: string): readonly Form[] | undefined =>
  FORMS[sign] ??
  FORMS[sign.normalize("NFD").charAt(0)] ??
  FORMS[sign.toLowerCase()];

/** Writes one form of a letter by hand: a little wider or higher, and its strokes a little bent. */
function written(
  [width, all]: Form,
  x: number,
  draw: () => number,
): Letter & { readonly width: number } {
  const wide = 1 + bell(draw) * 0.035;
  const high = 1 + bell(draw) * 0.03;
  const up = bell(draw) * 0.022;
  const [a, b] = [draw() * 6, draw() * 6];
  const bent = all.map((stroke) =>
    curveThrough(stroke).map(([u, v, press]): Pass => [
      x + u * wide + 0.028 * Math.sin(v * high * 2.1 + a) + 0.035 * v * high,
      v * high + up + 0.028 * Math.sin(u * wide * 2.6 + b),
      press,
    ]),
  );
  return { x, strokes: bent, width: width * wide };
}

/** How far a letter stands from the next one. */
function gapAfter(sign: string, next: string | undefined): number {
  if (next !== undefined && isTight(next)) return GAP * 0.85;
  return isTight(sign) ? GAP * 0.95 : GAP;
}

function layOut(text: string, seed: number): Line {
  const draw = drawsFrom(seed);
  const lastForm = new Map<string, number>();
  const letters: Letter[] = [];
  const signs = Array.from(text);
  let x = 0;
  for (const [i, sign] of signs.entries()) {
    if (sign === " ") {
      x += SPACE;
      continue;
    }
    const forms = formsOf(sign);
    if (forms === undefined) {
      letters.push({ x, strokes: [], unknown: sign });
      x += (WIDE.test(sign) ? 1.9 : 1.05) + 0.12;
      continue;
    }
    let form = Math.floor(draw() * forms.length);
    if (lastForm.get(sign) === form) form = (form + 1) % forms.length;
    lastForm.set(sign, form);
    const { width, ...own } = written(forms[form] as Form, x, draw);
    letters.push(own);
    x += width + gapAfter(sign, signs[i + 1]) + bell(draw) * 0.018;
  }
  return { letters, width: x - GAP };
}

/** The way of the brush on the canvas: where it passes, whither, and half its width there. */
interface Way {
  readonly at: readonly (readonly [number, number])[];
  readonly toward: readonly (readonly [number, number])[];
  readonly half: readonly number[];
}
interface Paper {
  readonly size: number;
  readonly pad: number;
  readonly base: number;
}

function wayOf(
  stroke: readonly Pass[],
  { size, pad, base }: Paper,
  load: number,
  draw: () => number,
): Way {
  const at = stroke.map(([u, v]) => [pad + u * size, base - v * size] as const);
  const last = at.length - 1;
  const uneven = Array.from({ length: 6 }, () => 1 + bell(draw) * 0.09);
  const toward = at.map((_, i) => {
    const [ax, ay] = at[Math.max(0, i - 1)] as readonly [number, number];
    const [bx, by] = at[Math.min(last, i + 1)] as readonly [number, number];
    const long = Math.hypot(bx - ax, by - ay) || 1;
    return [(bx - ax) / long, (by - ay) / long] as const;
  });
  // A small brush is round, and a large one is flat and lays thin lines across.
  const flat = between(size, [16, 34], [0.64, 0.42]);
  const half = toward.map(([dx, dy], i) => {
    const t = i / last;
    const angle = Math.atan2(-dy, dx);
    return (
      0.2 *
      size *
      0.5 *
      (stroke[i] as Pass)[2] *
      (flat + (1 - flat) * Math.abs(Math.sin(angle - 0.5))) *
      between(t, [0, 0.1, 0.86, 1], [0.62, 1, 1, 0.72]) *
      between(t, [0, 0.2, 0.4, 0.6, 0.8, 1], uneven) *
      (0.9 + 0.1 * load)
    );
  });
  return { at, toward, half };
}

/** How much a hair lacks paint on its way, from values that lie at even distances. */
function lackAt(t: number, uneven: readonly number[]): number {
  const at = t * (uneven.length - 1);
  const i = Math.min(uneven.length - 2, Math.floor(at));
  const from = uneven[i] as number;
  return from + ((uneven[i + 1] as number) - from) * (at - i);
}

/** One hair of the brush, `across` from -1 to 1 of its width. It runs dry toward the end. A name has thousands of these pieces and is painted between two frames, so nothing is made for each. */
function paintHair(
  c: OffscreenCanvasRenderingContext2D,
  { at, toward, half }: Way,
  across: number,
  load: number,
  draw: () => number,
): void {
  const own = 0.74 + draw() * 0.26;
  const uneven = Array.from({ length: CHANGES }, draw);
  let [lastX, lastY] = [0, 0];
  for (const [i, [px, py]] of at.entries()) {
    const [dx, dy] = toward[i] as readonly [number, number];
    const off = across * (half[i] as number);
    const [x, y] = [px - dy * off, py + dx * off];
    if (i > 0) {
      const t = i / (at.length - 1);
      const dry = Math.max(0, (t - 0.62) / 0.38) * 0.5 * (1.25 - load * 0.6);
      const lacks =
        lackAt(t, uneven) + Math.abs(across) * 0.25 - 0.55 + dry * 0.9;
      const thin =
        Math.min(1, Math.max(0, lacks * 2.4)) * Math.min(1, dry * 1.7 + 0.05);
      const white = Math.round(255 * own * (1 - thin));
      c.strokeStyle = `rgb(${white},${white},${white})`;
      c.beginPath();
      c.moveTo(lastX, lastY);
      c.lineTo(x, y);
      c.stroke();
    }
    lastX = x;
    lastY = y;
  }
}

/** How wide a name is at this size, which is the height of an x. */
export const widthOf = (text: string, size: number, seed: number): number =>
  layOut(text, seed).width * size;

/** Paints a name. `size` is the height of an x in pixels. */
export function letter(text: string, size: number, seed: number): Lettering {
  const line = layOut(text, seed);
  const draw = drawsFrom(seed + 9);
  const pad = Math.ceil(size * 1.1);
  const paper = { size, pad, base: Math.ceil(size * 2.1) };
  const canvas = new OffscreenCanvas(
    Math.ceil(line.width * size) + 2 * pad,
    Math.ceil(size * 3.2) + 2 * Math.ceil(size * 0.4),
  );
  const c = contextOf(canvas);
  c.lineCap = "round";
  c.globalCompositeOperation = "lighten";
  c.fillStyle = "#000";
  c.fillRect(0, 0, canvas.width, canvas.height);
  const hairs = Math.max(6, Math.min(16, Math.round(size * 0.34)));
  let load = 1;
  for (const { x, strokes: all, unknown } of line.letters) {
    if (unknown !== undefined) {
      c.fillStyle = "#e0e0e0";
      c.font = `${size * 1.85}px system-ui, sans-serif`;
      c.fillText(unknown, pad + x * size, paper.base);
    }
    load = load > 0.55 ? load - 0.1 : 1; // Back to the pot.
    for (const stroke of all) {
      const way = wayOf(stroke, paper, load, draw);
      const mean = way.half.reduce((a, b) => a + b, 0) / way.half.length;
      c.lineWidth = Math.max(0.7, (mean * 2 * 1.75) / hairs);
      for (let i = 0; i < hairs; i++) {
        paintHair(c, way, ((i + 0.5) / hairs) * 2 - 1, load, draw);
      }
    }
  }
  return { canvas, x: pad, y: paper.base, width: line.width * size };
}

function contextOf(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("A canvas gave nothing to paint on.");
  return context;
}

/** The strokes of a name, for somebody who writes it with a brush of his own: how hard it is pressed at every place, in heights of an x from the beginning of the baseline, up. Nothing if it has a sign that the letterer never drew. */
export function strokesOf(
  text: string,
  seed: number,
): { readonly strokes: readonly (readonly Pass[])[]; readonly width: number } {
  const { letters, width } = layOut(text, seed);
  const isKnown = letters.every(({ unknown }) => unknown === undefined);
  return { strokes: isKnown ? letters.flatMap((l) => l.strokes) : [], width };
}
