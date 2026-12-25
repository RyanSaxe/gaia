import { type Vec3, dot, fbm, noise, oneOf, smooth } from "@gaia/numbers";
import { sphereOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { ivy } from "../paint/masses.ts";
import type { Paint } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { scatter } from "../scatter.ts";
import { Surface } from "../surface.ts";
import { type Draw, UP, wobble } from "./chance.ts";
import type { Bed, Ground, Spot } from "./plot.ts";

interface Stone extends Spot {
  readonly size: number;
}

/** A worn face: the way it looks, and how far it lies from the middle. */
interface Facet {
  readonly n: Vec3;
  readonly far: number;
}

/** How far the stone reaches along `d`. A soft minimum, for worn edges between flat faces. */
const reachOf = (facets: readonly Facet[], d: Vec3): number =>
  facets.reduce((far, facet) => {
    const c = dot(d, facet.n);
    if (c <= 0.05) return far;
    const q = facet.far / c;
    const near = Math.max(0, 0.09 - Math.abs(q - far)) / 0.09;
    return Math.min(q, far) - near * near * 0.022;
  }, 1);

/** Everything about one stone that its painters share. */
interface Settled extends Stone {
  readonly surface: Surface;
  /** Where its foot is, and its own place in the noise. */
  readonly y: number;
  readonly k: number;
}

function settled(
  draw: Draw,
  { height }: Pick<Ground, "height">,
  { x, z, size: s }: Stone,
): Settled {
  const ball = sphereOf(1, 44, 30);
  const k = draw() * 99;
  const y = Math.min(
    height(x, z),
    height(x - s, z),
    height(x + s, z),
    height(x, z - s),
    height(x, z + s),
  );
  const flat = 0.62 + 0.2 * draw();
  const wide = 1.15 + 0.5 * draw();
  const yaw = draw() * 6.2832;
  const facets = Array.from({ length: 9 }, (_, i): Facet => {
    const a = i * 2.4 + draw();
    const up = i < 2 ? 1.5 : 0.7 * draw();
    return {
      n: normalized([Math.cos(a), up, Math.sin(a)]),
      far: 0.55 + 0.2 * draw(),
    };
  });
  const points = Array.from({ length: ball.count }, (_, i): Vec3 => {
    const d = ball.place(i);
    const rough = noise(d[0] * 3 + k, d[2] * 3 + d[1] * 2) - 0.5;
    const m = 1.3 * s * reachOf(facets, d) * (1 + 0.08 * rough);
    const u = d[0] * m * wide;
    const w = d[2] * m;
    return [
      x + u * Math.cos(yaw) - w * Math.sin(yaw),
      y - 0.12 * s + d[1] * m * flat * 1.25,
      z + u * Math.sin(yaw) + w * Math.cos(yaw),
    ];
  });
  return { x, z, size: s, surface: Surface.of(points, ball.index), y, k };
}

/** Its stains, its grain, and the moss that creeps up from the ground. */
function weathered(
  { bags }: Paint,
  { height }: Pick<Ground, "height">,
  { surface, size, y, k }: Settled,
): void {
  scatter(surface, 200, Math.trunc(k * 7), (p, n, draw) => {
    if (n[1] < -0.1) return;
    const b = fbm(p[0] * 4 + k, p[2] * 4 + p[1] * 4, 3);
    const w = 0.05 + 0.09 * draw();
    bags.stains.add({
      p,
      n,
      dir: [draw() - 0.5, draw() - 0.5, draw() - 0.5],
      w,
      h: w * 0.6,
      mark: MARK.puff,
      row: b > 0.56 ? R.moss : R.stone,
      tone: -0.25 + (b - 0.5) * 0.4,
      face: 0,
      lift: 0.015,
      seed: draw(),
    });
  });
  scatter(surface, 300, Math.trunc(k * 9), (p, n, draw) => {
    const b = fbm(p[0] * 5 + k, p[2] * 5 + p[1] * 6, 4);
    if (n[1] < 0 || Math.abs(b - 0.5) < 0.08) return;
    const w = 0.025 + 0.045 * draw();
    bags.solids.add({
      p,
      n,
      dir: [1, 0.4 * (draw() - 0.5), 0.3],
      w,
      h: w * 0.5,
      mark: oneOf([MARK.ragged, MARK.blot, MARK.blot3], draw),
      row: b < 0.42 && draw() < 0.5 ? R.moss : R.stone,
      tone: -0.2 + (b - 0.5) * 0.32,
      face: 0,
      lift: 0.008,
      seed: draw(),
    });
  });
  ivy(bags.leaves, surface, {
    per: 1500,
    seed: Math.trunc(k * 5),
    size: 0.032,
    thick: 0.03,
    row: R.moss,
    tone: -0.16,
    contrast: 0.5,
    cover: (p) =>
      (p[1] < height(p[0], p[2]) ? 0 : 1) *
      (0.72 -
        (1.5 * (p[1] - y)) / size +
        (fbm(p[0] * 3 + k, p[2] * 3, 2) - 0.5) * 0.9),
  });
}

/** An old boulder settled in the earth: a few broad worn faces, a sunlit crown, a cool side, and moss and grass that creep up from the ground. */
export function rock(
  { paint }: Bed,
  draw: Draw,
  ground: Pick<Ground, "height" | "tone">,
  asked: Stone,
): void {
  const stone = settled(draw, ground, asked);
  const { surface, x, z, size, y } = stone;
  const places = Array.from({ length: surface.count }, (_, i) =>
    surface.place(i),
  );
  paint.washes.push({
    mesh: surface,
    row: R.stone,
    patch: 0.5,
    rough: 0.14,
    tone: places.map(
      (p) => -0.27 + 0.17 * smooth(-0.1, 0.7, (p[1] - y) / size),
    ),
  });
  weathered(paint, ground, stone);
  for (const [px, py, pz] of places) {
    if (Math.abs(py - ground.height(px, pz)) > 0.05 * size + 0.02) continue;
    for (let c = 0; c < 2; c++) {
      const h = 0.035 + 0.05 * draw();
      const u = px + (px - x) * 0.1 + wobble(draw, 0.05);
      const w = pz + (pz - z) * 0.1 + wobble(draw, 0.05);
      paint.bags.grass.add({
        p: [u, ground.height(u, w) + h * 0.7, w],
        n: UP,
        dir: [0, 0, 0],
        w: h,
        h,
        mark: MARK.tuft,
        row: R.lawn,
        tone: ground.tone(u, w) - 0.03 + wobble(draw, 0.04),
        face: 1,
        seed: draw(),
        flex: 0.01,
      });
    }
  }
}
