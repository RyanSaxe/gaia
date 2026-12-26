// The one who walks in the world, tiny, where they stand on the map: a blue coat, a
// straw hat, a stick, and the shadow at the feet.

/** The figure's height in pixels, and its width by its height. */
const SIZE = 160;
export const FIGURE_FORM = 0.8;
/** Where its feet are, as a share of the picture's height. */
export const FEET = 0.9;

type Point = readonly [x: number, y: number];
interface Stroke {
  readonly color: string;
  readonly width: number;
  readonly from: Point;
  readonly to: Point;
}
const stroke = (
  color: string,
  width: number,
  from: Point,
  to: Point,
): Stroke => ({ color, width, from, to });

/** Pale, thin paint round it, so that it stands off from grass and roofs. Then legs, coat, arm, stick, scarf, face and hat. */
const STROKES = [
  stroke("rgba(246, 236, 204, 0.55)", 26, [0, -30], [0, -62]),
  stroke("#4a3a30", 6, [-4, -22], [-6, -1]),
  stroke("#3f322b", 6, [4, -22], [6, -1]),
  stroke("#2f5f86", 17, [0, -52], [0, -26]),
  stroke("#3f7ba6", 8, [-3, -54], [-5, -28]),
  stroke("#274c6c", 6, [6, -50], [13, -34]),
  stroke("#6b4c2e", 3, [15, -48], [16, -1]),
  stroke("#c8453a", 5, [-6, -58], [6, -57]),
  stroke("#e8b98f", 10, [0, -67], [0, -65]),
  stroke("#d9b35f", 6, [-13, -71], [13, -71]),
  stroke("#ecd08a", 10, [-4, -76], [4, -76]),
];

/** Paints it. `turn` is which way it looks, as seen by who painted the map. */
export function figure(turn: number): OffscreenCanvas {
  const canvas = new OffscreenCanvas(SIZE * FIGURE_FORM, SIZE);
  const c = canvas.getContext("2d");
  if (c === null) throw new Error("A canvas gave nothing to paint on.");
  const side = Math.sin(turn) > 0 ? 1 : -1;
  c.translate((SIZE * FIGURE_FORM) / 2, SIZE * FEET);
  c.scale((side * SIZE) / 100, SIZE / 100);
  c.fillStyle = "rgba(20, 48, 44, 0.42)";
  c.beginPath();
  c.ellipse(8, 1, 21, 5, -0.12, 0, 7);
  c.fill();
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const { color, width, from, to } of STROKES) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(...from);
    c.lineTo(...to);
    c.stroke();
  }
  return canvas;
}
