import { describe, expect, it } from "vitest";
import { KINDS, MATERIALS, type Seen, type SpotKind } from "../seen.ts";
import { houseIn } from "./house.ts";
import { type Point, type Way, middleOf } from "./lines.ts";
import { plan } from "./plan.ts";
import type { Color, Stage, Step, Stroke } from "./stroke.ts";

const WIDTH = 140;
const HEIGHT = 80;
const SCALE = 8;
const CANVAS = { width: WIDTH * SCALE, height: HEIGHT * SCALE };
const SKY: Color = [0.3, 0.6, 0.9];
const WALL: Color = [0.9, 0.8, 0.6];
const ROOF: Color = [0.55, 0.25, 0.2];
const LEAF: Color = [0.25, 0.5, 0.2];
const GRASS: Color = [0.45, 0.65, 0.3];
const BLADE: Color = [0.8, 0.85, 0.35];

type Spot = readonly [kind: SpotKind, color: Color, far: number];
const isWithin = (x: number, y: number, far: number): boolean =>
  Math.hypot(x, y) < far;

function spotAt(x: number, y: number): Spot {
  const beside = Math.abs(x - 50);
  if (y > 18 && y < 34 && beside < 10 + (y - 18) * 1.3) {
    return ["house", ROOF, 30];
  }
  if (y >= 34 && y < 58 && beside < 26) return ["house", WALL, 30];
  if (isWithin(x - 110, y - 32, 22)) return ["tree", LEAF, 25];
  if (y < 56) return ["air", SKY, Infinity];
  return ["ground", GRASS, 1700 / (y - 40)];
}
/** A house with a roof before a sky, a tree beside it, and a meadow below. */
function place(): Seen {
  const count = WIDTH * HEIGHT;
  const colors = new Float32Array(count * 3);
  const kinds = new Uint8Array(count);
  const distances = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const [kind, color, far] = spotAt(i % WIDTH, Math.floor(i / WIDTH));
    colors.set(color, i * 3);
    kinds[i] = KINDS.indexOf(kind);
    distances[i] = far;
  }
  return { width: WIDTH, height: HEIGHT, colors, kinds, distances };
}
/** All until a stage, usually until sky and land are closed. */
function planned(
  isOver: boolean,
  seen = place(),
  until: Stage = "closed",
): Step[] {
  const steps: Step[] = [];
  for (const step of plan(seen, { canvas: CANVAS, isOver })) {
    steps.push(step);
    if (step.is === "reached" && step.stage === until) break;
  }
  return steps;
}
/** The same place, with light blades of grass that stand in the meadow. */
function grown(): Seen {
  const seen = place();
  for (let x = 4; x < WIDTH; x += 9) {
    for (let y = 63; y < 73; y++) {
      seen.colors.set(BLADE, (y * WIDTH + x) * 3);
      seen.colors.set(BLADE, (y * WIDTH + x + 1) * 3);
    }
  }
  return seen;
}
const onLinen = planned(false);
const overPicture = planned(true);
function strokesUntil(stage: Stage, isOver = false): Stroke[] {
  const steps = isOver ? overPicture : onLinen;
  const end = steps.findIndex(
    (step) => step.is === "reached" && step.stage === stage,
  );
  return steps
    .slice(0, end)
    .flatMap((step) => (step.is === "stroke" ? [step.stroke] : []));
}

function off(way: Way, [x, y]: Point): number {
  return Math.min(
    ...way.slice(1).map(([bx, by], i) => {
      const [ax, ay] = way[i] as Point;
      const dx = bx - ax;
      const dy = by - ay;
      const along = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
      const share = Math.min(1, Math.max(0, along));
      return Math.hypot(x - ax - share * dx, y - ay - share * dy);
    }),
  );
}
/** The share of the canvas that some stroke goes over. */
function coveredBy(strokes: readonly Stroke[]): number {
  let covered = 0;
  let all = 0;
  for (let y = 4; y < CANVAS.height; y += 16) {
    for (let x = 4; x < CANVAS.width; x += 16) {
      all++;
      if (strokes.some((s) => off(s.way, [x, y]) < s.width / 2)) covered++;
    }
  }
  return covered / all;
}
const isLike = (a: Color, b: Color): boolean =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.16;
const lightOf = ({ from }: Stroke): number => from[0] + from[1] + from[2];
/** The middle of a stroke, in spots. */
const spotOf = ({ way }: Stroke): Point => {
  const [x, y] = middleOf(way);
  return [x / SCALE, y / SCALE];
};

describe("what the painter does with a place", () => {
  it("is the same every time", () => {
    expect(planned(true)).toEqual(overPicture);
  });
  it("begins with the pencil on an empty canvas", () => {
    const [first] = strokesUntil("covered");
    expect(first?.tool).toBe("pencil");
  });
  it("begins with brisk searching pencil lines and crisp dry-brush block-in on bare linen", () => {
    const pencil = strokesUntil("sketched");
    expect(pencil.length).toBeGreaterThan(0);
    expect(pencil.length).toBeLessThanOrEqual(52);
    expect(pencil.every(({ tool }) => tool === "pencil")).toBe(true);
    const block = strokesUntil("covered").slice(pencil.length);
    expect(block.length).toBeGreaterThan(10);
    const meanDry = block.reduce((sum, { dry }) => sum + dry, 0) / block.length;
    expect(meanDry).toBeGreaterThan(0.3);
    expect(block.some(({ dry }) => dry >= 0.4)).toBe(true);
    const closed = strokesUntil("closed").slice(pencil.length + block.length);
    expect(closed.some(({ on }) => on === "house")).toBe(true);
    expect(closed.some(({ on }) => on === "ground")).toBe(true);
    expect(closed.some(({ on }) => on === "tree")).toBe(true);
  });
  it("begins with his widest brush over another picture, and without a pencil", () => {
    const strokes = strokesUntil("covered", true);
    expect(strokes.every(({ tool }) => tool === "brush")).toBe(true);
    const widest = Math.max(...strokes.map(({ width }) => width));
    expect(strokes[0]?.width).toBeGreaterThan(widest * 0.6);
  });
  it("leaves nothing of the other picture after a hundred strokes or so", () => {
    const strokes = strokesUntil("washed", true);
    expect(strokes.length).toBeLessThan(130);
    expect(coveredBy(strokes)).toBeGreaterThan(0.985);
  });
  it("lays coats over the washes on the land too, below a sky without end", () => {
    const washes = strokesUntil("washed", true);
    const coats = strokesUntil("closed", true).slice(washes.length);
    const onLand = coats.filter((stroke) => stroke.on === "ground");
    expect(onLand.length).toBeGreaterThan(20);
  });
  it("paints roof and wall apart, each in its own color", () => {
    const house = strokesUntil("covered", true).filter(
      (stroke) => stroke.on === "house",
    );
    const roof = house.filter((stroke) => spotOf(stroke)[1] < 32);
    const wall = house.filter((stroke) => spotOf(stroke)[1] > 38);
    expect(roof.some(({ from }) => isLike(from, ROOF))).toBe(true);
    expect(wall.some(({ from }) => isLike(from, WALL))).toBe(true);
  });
  it("sets the blades of a meadow while somebody still waits, as strokes that stand", () => {
    const steps = planned(false, grown(), "refined");
    const painted = steps.findIndex(
      (step) => step.is === "reached" && step.stage === "painted",
    );
    const blades = steps
      .slice(painted)
      .flatMap((step) => (step.is === "stroke" ? [step.stroke] : []))
      .filter(({ on, from }) => on === "ground" && isLike(from, BLADE));
    expect(blades.length).toBeGreaterThan(8);
    const standing = blades.filter(({ way }) => {
      const [[ax, ay], [bx, by]] = [way[0], way.at(-1)] as [Point, Point];
      return Math.abs(by - ay) > 2 * Math.abs(bx - ax);
    });
    expect(standing.length).toBeGreaterThan(blades.length * 0.7);
    // The whole picture is thought out here, which takes long on a busy machine.
  }, 30_000);
  it("lays a tree in dark, and its light on top", () => {
    const crown = strokesUntil("covered", true).filter((stroke) => {
      const [x, y] = spotOf(stroke);
      return isWithin(x - 110, y - 32, 16);
    });
    const [first, last] = [crown[0], crown.at(-1)] as [Stroke, Stroke];
    expect(crown.length).toBeGreaterThan(3);
    expect(lightOf(first)).toBeLessThan(lightOf(last));
  });
  it("plans a compact 4-stage alla-prima portrait stopping at refined", () => {
    const portraitCanvas = { width: WIDTH * SCALE, height: HEIGHT * SCALE };
    const steps = [
      ...plan(place(), { canvas: portraitCanvas, style: "portrait" }),
    ];
    const reached = steps.flatMap((step) =>
      step.is === "reached" ? [step.stage] : [],
    );
    expect(reached).toEqual([
      "sketched",
      "washed",
      "covered",
      "closed",
      "painted",
      "refined",
    ]);
    const sketchedEnd = steps.findIndex(
      (step) => step.is === "reached" && step.stage === "sketched",
    );
    const pencil = steps
      .slice(0, sketchedEnd)
      .flatMap((step) => (step.is === "stroke" ? [step.stroke] : []));
    expect(pencil.length).toBeGreaterThan(0);
    expect(pencil.length).toBeLessThanOrEqual(32);
    expect(pencil.every(({ tool }) => tool === "pencil")).toBe(true);
    const totalStrokes = steps.filter((step) => step.is === "stroke").length;
    expect(totalStrokes).toBeGreaterThan(250);
    expect(totalStrokes).toBeLessThan(900);
  });
  it("recognizes portrait-sized glass windows and keeps wood out of red roofs in houseIn", () => {
    const w = 80;
    const h = 80;
    const colors = new Float32Array(w * h * 3).fill(0.5);
    const kinds = new Uint8Array(w * h);
    const distances = new Float32Array(w * h).fill(20);
    const materials = new Uint8Array(w * h).fill(MATERIALS.indexOf("other"));
    const paint = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      mat: (typeof MATERIALS)[number],
    ): void => {
      const idx = MATERIALS.indexOf(mat);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * w + x;
          kinds[i] = KINDS.indexOf("house");
          materials[i] = idx;
        }
      }
    };
    // Terracotta roof, plaster wall, wooden timber porch (should NOT merge into roof), and 4x4 glass window with white frame.
    paint(14, 12, 66, 30, "red");
    paint(18, 30, 62, 66, "wall");
    paint(18, 48, 30, 66, "wood");
    paint(41, 41, 49, 49, "white");
    paint(43, 43, 47, 47, "glass");

    const seen: Seen = {
      width: w,
      height: h,
      colors,
      kinds,
      distances,
      materials,
    };
    const house = houseIn(seen, (i) => KINDS[kinds[i] as number] === "house");
    expect(house.panes.length).toBeGreaterThanOrEqual(1);
    // Wooden porch spot (24, 56) must stay out of `roof` because red roof pixels exist.
    expect(house.parts?.roof[56 * w + 24]).toBe(0);
    expect(house.parts?.beam[56 * w + 24]).toBe(1);
  });
});
