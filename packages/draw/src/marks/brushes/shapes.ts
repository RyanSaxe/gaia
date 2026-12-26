// The sixteen brushes, drawn on one sheet. Each is a white silhouette in a square of
// 256 pixels, with its middle at zero.

import { MARK } from "@gaia/forms";
import { drawsFrom } from "@gaia/numbers";

/** Pixels along the side of a brush, and of the sheet. */
export const SIDE = 256;
export const SHEET = SIDE * 4;

type Pen = OffscreenCanvasRenderingContext2D;
type Draw = () => number;

/** Nearly a whole turn, as the shapes were drawn with. */
const TURN = 6.28;

/** Dabs and leaves, and the chance that makes no two alike. */
class Brush {
  readonly pen: Pen;
  readonly draw: Draw;

  constructor(pen: Pen, draw: Draw) {
    this.pen = pen;
    this.draw = draw;
  }

  /** Between `least` and so much more. */
  some(least: number, more: number): number {
    return least + this.draw() * more;
  }

  #placed(x: number, y: number, turn: number, shape: () => void): void {
    const { pen } = this;
    pen.save();
    pen.translate(x, y);
    pen.rotate(turn);
    pen.beginPath();
    shape();
    pen.fill();
    pen.restore();
  }

  /** An ellipse whose rim is a little off. */
  blob(
    [x, y]: readonly [number, number],
    [wide, high]: readonly [number, number],
    turn: number,
    off = 0.12,
    corners = 26,
  ): void {
    this.#placed(x, y, turn, () => {
      const [p, q] = [this.draw() * 9, this.draw() * 9];
      for (let i = 0; i <= corners; i++) {
        const t = (i / corners) * 6.28318;
        const k =
          1 + off * (Math.sin(t * 3 + p) * 0.6 + Math.sin(t * 5 + q) * 0.4);
        const at = [Math.cos(t) * wide * k, Math.sin(t) * high * k] as const;
        if (i === 0) this.pen.moveTo(...at);
        else this.pen.lineTo(...at);
      }
    });
  }

  leaf(
    [x, y]: readonly [number, number],
    turn: number,
    long: number,
    wide: number,
  ): void {
    const { pen } = this;
    const [l, w] = [long, wide];
    this.#placed(x, y, turn, () => {
      pen.moveTo(-l * 0.5, 0);
      pen.bezierCurveTo(-l * 0.2, -w, l * 0.3, -w * 0.85, l * 0.5, 0);
      pen.bezierCurveTo(l * 0.3, w * 0.85, -l * 0.2, w, -l * 0.5, 0);
    });
  }

  /** One closed line through curves of three points each. */
  outline(
    from: readonly [number, number],
    curves: readonly (readonly [
      number,
      number,
      number,
      number,
      number,
      number,
    ])[],
  ): void {
    const { pen } = this;
    pen.beginPath();
    pen.moveTo(...from);
    for (const curve of curves) pen.bezierCurveTo(...curve);
    pen.fill();
  }
}

function clump(brush: Brush): void {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TURN + brush.draw() * 0.4;
    const d = i === 0 ? 0 : brush.some(52, 22);
    const size = [brush.some(34, 18), brush.some(30, 14)] as const;
    const at = [Math.cos(a) * d, Math.sin(a) * d * 0.86] as const;
    brush.blob(at, size, brush.draw() * 3, 0.14);
  }
  brush.blob([0, 0], [58, 50], 0);
}

function leaves(brush: Brush): void {
  for (let i = 0; i < 11; i++) {
    const [a, d] = [brush.draw() * TURN, Math.sqrt(brush.draw()) * 82];
    const turn = a + (brush.draw() - 0.5) * 1.4;
    const at = [Math.cos(a) * d, Math.sin(a) * d] as const;
    brush.leaf(at, turn, brush.some(62, 26), brush.some(17, 8));
  }
}

/** The stroke of a flat brush, frayed at both ends. */
function flat({ pen, draw }: Brush): void {
  pen.beginPath();
  pen.moveTo(-114, -26);
  for (let i = 0; i <= 8; i++) pen.lineTo(-110 + i * 27, -30 - draw() * 9);
  for (let i = 0; i <= 7; i++) pen.lineTo(100 + draw() * 22, -30 + i * 8.6);
  for (let i = 8; i >= 0; i--) pen.lineTo(-110 + i * 27, 30 + draw() * 9);
  for (let i = 7; i >= 0; i--) pen.lineTo(-104 - draw() * 20, -30 + i * 8.6);
  pen.fill();
}

function tuft(brush: Brush): void {
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * 15 + brush.draw() * 8;
    const lean = (i - 4) * 11 + (brush.draw() - 0.35) * 34;
    const [high, w] = [brush.some(120, 100), brush.some(7, 4)];
    // Every blade narrows to a root of its own, the outer ones higher up. If all ended low down they would be one strip that the ground cuts off in a straight line.
    const foot = 76 - 42 * Math.abs((i - 4) / 4) ** 1.3 + 8 * Math.sin(i * 5.3);
    const tip = 122 - high;
    const at = (k: number): number => foot + (tip - foot) * k;
    const top = x * 0.7;
    brush.outline(
      [x * 0.5, foot],
      [
        [x * 0.56 - w * 0.7, at(0.3), top - w * 0.65, at(0.6), top + lean, tip],
        [top + w * 0.8, at(0.55), x * 0.6 + w * 0.75, at(0.3), x * 0.5, foot],
      ],
    );
  }
}

function petal(brush: Brush): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.283;
    brush.blob([Math.cos(a) * 54, Math.sin(a) * 54], [46, 34], a, 0.08);
  }
}

function puff({ pen }: Brush): void {
  const fill = pen.createRadialGradient(0, 0, 14, 0, 0, 122);
  fill.addColorStop(0, "rgba(255,255,255,1)");
  fill.addColorStop(0.55, "rgba(255,255,255,.75)");
  fill.addColorStop(1, "rgba(255,255,255,0)");
  pen.fillStyle = fill;
  pen.fillRect(-SIDE / 2, -SIDE / 2, SIDE, SIDE);
}

function birch(brush: Brush): void {
  brush.blob([8, 6], [44, 30], 0.5, 0.3);
  for (let i = 0; i < 15; i++) {
    const [a, d] = [brush.draw() * TURN, 26 + brush.draw() ** 0.8 * 78];
    const q = brush.some(0.6, 0.75);
    const at = [Math.cos(a) * d, Math.sin(a) * d * 0.9] as const;
    brush.blob(at, [25 * q, 15 * q], brush.draw() * TURN, 0.18);
  }
}

function dots(brush: Brush): void {
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + brush.draw();
    const d = Math.sqrt((i + 0.4) / 9) * 100;
    const size = [brush.some(17, 9), brush.some(15, 8)] as const;
    const at = [Math.cos(a) * d, Math.sin(a) * d] as const;
    brush.blob(at, size, brush.draw() * 3, 0.14);
  }
}

function lobed(brush: Brush): void {
  brush.blob([0, 0], [62, 48], 0.2, 0.2);
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * TURN + brush.draw() * 0.35;
    const d = brush.some(62, 28);
    const turn = a + (brush.draw() - 0.5) * 0.9;
    const at = [Math.cos(a) * d * 0.86, Math.sin(a) * d * 0.72] as const;
    brush.leaf(at, turn, brush.some(58, 24), brush.some(22, 9));
  }
}

function ragged(brush: Brush): void {
  brush.blob([0, 0], [80, 50], 0, 0.24, 40);
  for (let i = 0; i < 16; i++) {
    const a = brush.draw() * TURN;
    const at = [
      Math.cos(a) * brush.some(70, 30),
      Math.sin(a) * brush.some(46, 30),
    ] as const;
    const turn = a + (brush.draw() - 0.5) * 1.6;
    brush.leaf(at, turn, brush.some(34, 34), brush.some(11, 11));
  }
}

/** By the numbers they have in `MARK`. They are drawn in that order, since all share one stream of chance. */
const BRUSHES: Readonly<Record<keyof typeof MARK, (brush: Brush) => void>> = {
  dab: (brush) => brush.blob([0, 0], [108, 78], 0, 0.13),
  clump,
  leaves,
  flat,
  tuft,
  blot: (brush) => {
    brush.blob([-26, 10], [66, 48], 0.4, 0.2);
    brush.blob([44, -22], [48, 40], -0.6, 0.22);
    brush.blob([30, 40], [34, 24], 0.3, 0.24);
  },
  petal,
  puff,
  birch,
  dots,
  lobed,
  streak: (brush) =>
    brush.outline(
      [-122, 8],
      [
        [-60, -46, 40, -40, 122, -6],
        [50, 22, -40, 44, -122, 8],
      ],
    ),
  /** The bell of a flower. */
  blot2: (brush) =>
    brush.outline(
      [-20, -112],
      [
        [-58, -92, -56, -10, -88, 52],
        [-96, 92, -52, 104, -30, 94],
        [-12, 122, 26, 120, 40, 96],
        [72, 104, 98, 84, 86, 48],
        [56, -10, 58, -92, 20, -112],
      ],
    ),
  blade: (brush) =>
    brush.outline(
      [0, 124],
      [
        [-52, 60, -58, -30, -6, -124],
        [60, -40, 52, 60, 0, 124],
      ],
    ),
  blot3: (brush) => {
    brush.blob([-40, 0], [60, 34], -0.3, 0.26);
    brush.blob([40, 14], [58, 32], 0.4, 0.24);
    brush.blob([6, -46], [26, 20], 0, 0.2);
    brush.blob([96, -44], [15, 11], 1, 0.2);
  },
  ragged,
};

/** The silhouettes of all brushes: how much of each pixel of the sheet is painted, 0 to 255. */
export function silhouettes(): Uint8Array {
  // It is read back at once, so it is painted without the graphics chip, which would round otherwise on every computer.
  const pen = new OffscreenCanvas(SHEET, SHEET).getContext("2d", {
    willReadFrequently: true,
  });
  if (pen === null) throw new Error("The brushes can't be painted.");
  const brush = new Brush(pen, drawsFrom(12));
  const names = Object.keys(MARK) as (keyof typeof MARK)[];
  for (const [i, name] of names.entries()) {
    const [x, y] = [(i % 4) * SIDE, (i >> 2) * SIDE];
    pen.save();
    pen.beginPath();
    pen.rect(x, y, SIDE, SIDE);
    pen.clip();
    pen.translate(x + SIDE / 2, y + SIDE / 2);
    pen.fillStyle = "#fff";
    BRUSHES[name](brush);
    pen.restore();
  }
  const { data } = pen.getImageData(0, 0, SHEET, SHEET);
  return Uint8Array.from(
    { length: SHEET ** 2 },
    (_, i) => data[i * 4 + 3] as number,
  );
}
