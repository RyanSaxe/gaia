import { TAU, type Vec3, add, along, oneOf } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { limbOf } from "../limb.ts";
import { type Line, curve, pointOn } from "../lines.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { type Growth, atHeight, raised, timber } from "./growth.ts";

interface Bramble {
  readonly at: Vec3;
  readonly size: number;
  /** How many leaves it has. */
  readonly n: number;
}

/** One cane of a bramble: its line, and the ways along the ground out from its root and across. */
interface Cane {
  readonly line: Line;
  readonly out: Vec3;
  readonly side: Vec3;
}

/** One leaf along a cane, and now and then a flower on it. */
function leaf(
  { planter }: Growth,
  draw: Draw,
  { line, out, side }: Cane,
  t: number,
  size: number,
  bears: boolean,
): void {
  const { leaves, bloom } = planter.paint.bags;
  const isUnder = draw() < 0.35;
  const o = (draw() + draw() - 1) * 0.22 * size;
  const s = (0.03 + 0.016 * draw()) * (isUnder ? 1.35 : 1) * Math.sqrt(size);
  const beside = along(pointOn(line, t), side, o);
  const lift = isUnder ? -(0.05 + 0.2 * draw()) * size : 0.05 * size * draw();
  const hung = raised(beside, lift);
  const p = hung[1] < 0.01 ? atHeight(hung, 0.02 + 0.03 * draw()) : hung;
  const e = o < 0 ? -1 : 1;
  leaves.add({
    p,
    n: normalized([out[0] * 0.4 + side[0] * o, 1, out[2] * 0.4 + side[2] * o]),
    dir: [side[0] * e + out[0] * draw(), -0.25, side[2] * e + out[2] * draw()],
    w: s * 1.25,
    h: s * 0.85,
    mark: oneOf([MARK.leaves, MARK.birch, MARK.lobed], draw),
    row: isUnder ? R.deep : R.leaf,
    tone:
      (isUnder ? -0.17 : -0.06) + 0.05 * (draw() - 0.5) + 0.05 * (p[1] / size),
    face: 0.4,
    seed: draw(),
    flex: 0.01,
  });
  if (!bears || isUnder || draw() >= 0.05) return;
  bloom.add({
    p: raised(p, 0.02),
    n: [0, 1, 0],
    dir: [draw() - 0.5, 0, draw() - 0.5],
    w: 0.016,
    h: 0.015,
    mark: MARK.petal,
    row: R.daisy,
    tone: -0.02,
    face: 0.6,
    seed: draw(),
  });
}

/** Bramble on dead wood: a few canes that arch out of one root and come down again, with leaves along them. */
export function bramble(
  of: Growth,
  draw: Draw,
  { at, size, n }: Bramble,
): void {
  const canes = 5 + Math.trunc(draw() * 3);
  const first = draw() * TAU;
  const each = Math.round(n / canes);
  const bears = draw() < 0.6;
  for (let i = 0; i < canes; i++) {
    const a = first + i * 2.4 + 0.6 * draw();
    const l = size * (0.6 + 0.6 * draw());
    const up = size * (0.4 + 0.35 * draw());
    const out: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const on = (share: number, high: number): Vec3 =>
      add(along(at, out, share * l), [0, high, 0]);
    const line = curve(
      [at, on(0.3, up), on(0.75, 0.85 * up), on(1.1, 0.05 * size)],
      10,
    );
    const limb = limbOf(line, (t) => 0.004 * size * (1 - 0.6 * t) + 0.0015, {
      sides: 4,
    });
    timber(of, limb, R.moss, -0.16);
    const cane = { line, out, side: [-out[2], 0, out[0]] as const };
    for (let j = 0; j < each; j++) {
      const t = 0.08 + 0.9 * ((j + draw()) / each);
      leaf(of, draw, cane, t, size, bears);
    }
  }
}
