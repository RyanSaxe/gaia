// What people bring to a tree: a stake for a sapling, and for a great one a seat
// round the trunk, a swing on a stout limb and lanterns for the evening.

import {
  TAU,
  type Vec3,
  add,
  along,
  dot,
  mix,
  scale,
  sub,
} from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { limbOf } from "../limb.ts";
import { type Line, curve, pointOn, wayOn } from "../lines.ts";
import { R } from "../paint/light.ts";
import { normalized } from "../paint/turns.ts";
import type { Surface } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import { tubeOf } from "../tube.ts";
import {
  type Growth,
  atHeight,
  raised,
  reachOf,
  sizeOf,
  timber,
} from "./growth.ts";

const SIDES = 8;
const DEEP = 0.46;

/** A plank seat round a great trunk, with a gap where people step through. */
export function seat({ planter }: Growth, draw: Draw, trunk: Surface): void {
  const { built } = planter.paint;
  let inner = 0;
  for (let i = 0; i < trunk.count; i++) {
    const p = trunk.place(i);
    if (p[1] <= 0.3 || p[1] >= 0.75) continue;
    inner = Math.max(inner, reachOf(p) + 0.12);
  }
  const first = draw() * TAU;
  const corner = Math.tan(Math.PI / SIDES);
  for (let i = 0; i < SIDES - 1; i++) {
    const middle = inner + DEEP / 2;
    const span = 2 * middle * corner;
    const pose = new Matrix4().makeRotationY(first + (i * TAU) / SIDES);
    const box = (at: Vec3, size: Vec3, tone: number): void =>
      built.box(at, size, R.timber, tone, { pose });
    for (let k = 0; k < 3; k++) {
      const o = inner + (k + 0.5) * (DEEP / 3);
      box(
        [0, 0.45 + 0.008 * draw(), o],
        [2 * o * corner - 0.02, 0.055, DEEP / 3 - 0.025],
        0.05 * draw() + 0.02,
      );
    }
    box(
      [0, 0.4, inner + DEEP - 0.02],
      [2 * (inner + DEEP) * corner - 0.04, 0.08, 0.03],
      -0.04,
    );
    for (const s of [-1, 1]) {
      for (const o of [inner + 0.05, inner + DEEP - 0.06]) {
        box([s * span * 0.38, -0.79, o], [0.07, 2.42, 0.07], -0.12);
      }
      box([s * span * 0.38, 0.39, middle], [0.06, 0.07, DEEP - 0.08], -0.14);
    }
  }
}

/** How high the board of a swing hangs. */
const SEAT = 0.52;

/** A swing on two ropes from a stout limb, about a share `t` of the way along it. */
export function swing(of: Growth, line: Line, t: number): void {
  const from = pointOn(line, t);
  const way = wayOn(line, t);
  const axis = normalized([way[0], 0, way[2]]);
  const side: Vec3 = [-axis[2], 0, axis[0]];
  // The limb climbs and bends from one rope to the other, so each begins inside the wood itself.
  const places = Array.from({ length: 81 }, (_, i) =>
    pointOn(line, t + (i - 40) / 200),
  );
  const anchors = ([-0.26, 0.26] as const).map((s) => {
    const off = (p: Vec3): number => Math.abs(dot(sub(p, from), axis) - s);
    return { s, top: places.reduce((a, p) => (off(p) < off(a) ? p : a)) };
  });
  const [left, right] = anchors as [
    (typeof anchors)[number],
    (typeof anchors)[number],
  ];
  const pivot = mix(left.top, right.top, 0.5);
  const span = sub(right.top, left.top);
  const hingeAxis = sizeOf(span) > 1e-4 ? normalized(span) : axis;
  const phase =
    (Math.abs(pivot[0] * 13.7 + pivot[1] * 5.1 + pivot[2] * 7.3) % 1) * TAU;
  const moving = of.planter.paint.moving({
    kind: "sway",
    pivot,
    axis: hingeAxis,
    amp: 0.09,
    speed: 1.15,
    phase,
  });
  for (const { s, top } of anchors) {
    const low = atHeight(along(along(from, axis, s), side, 0.1), SEAT);
    const rope = tubeOf(curve([top, mix(top, low, 0.5), low], 6), () => 0.014, {
      sides: 5,
      uneven: 0,
    });
    moving.wood.add(rope, R.earth, 0);
  }
  const pose = new Matrix4()
    .makeRotationY(-Math.atan2(axis[2], axis[0]))
    .setPosition(from[0] + side[0] * 0.1, 0, from[2] + side[2] * 0.1);
  moving.built.box([0, SEAT, 0], [0.68, 0.045, 0.24], R.timber, 0.04, { pose });
}

/** A paper lantern on a cord. Gives back where its light is. */
export function lantern(of: Growth, draw: Draw, from: Vec3): Vec3 {
  const y = Math.max(2.35, from[1] - (0.9 + 1.6 * draw()));
  const at = atHeight(from, y);
  const w = 0.1 + 0.04 * draw();
  const tall = w * 1.25;
  const on = (k: number): Vec3 => raised(at, k * tall);
  const cord = limbOf([from, mix(from, at, 0.5), on(1)], () => 0.006, {
    sides: 4,
    free: true,
  });
  timber(of, cord, R.earth, -0.1);
  const paper = limbOf(
    Array.from({ length: 9 }, (_, i) => raised(at, tall * (1 - i / 4))),
    (t) => w * Math.sin(Math.PI * (0.14 + 0.72 * t)) ** 0.6,
    {
      sides: 14,
      tone: (t) => (Math.round(t * 8) % 2 === 0 ? 0 : -0.05),
    },
  );
  timber(of, paper, R.lamp, 0.24);
  for (const s of [-1, 1]) {
    const cap = limbOf(
      [0.94, 1.02, 1.1].map((k) => raised(at, s * tall * k)),
      () => w * 0.55,
      { sides: 10 },
    );
    timber(of, cap, R.timber, -0.05);
  }
  return at;
}

/** A sapling that someone planted has a stake and a soft tie. */
export function stake(
  of: Growth,
  draw: Draw,
  line: Line,
  height: number,
): void {
  const a = draw() * TAU;
  const tie = pointOn(line, Math.min(0.24, 0.62 / height));
  const root = line[0] as Vec3;
  const foot: Vec3 = [
    root[0] + Math.cos(a) * 0.13,
    -0.2,
    root[2] + Math.sin(a) * 0.13,
  ];
  const top = add(tie, [Math.cos(a) * 0.07, 0.05, Math.sin(a) * 0.07]);
  // It narrows to nothing within a hair of its top, so that is closed.
  const tip = add(top, [0, 0.002, 0]);
  const post = limbOf(
    [foot, mix(foot, top, 0.5), top, tip],
    (t) => (t < 1 ? 0.013 : 0),
    { sides: 7, free: true },
  );
  timber(of, post, R.timber, -0.04);
  const beside = atHeight(add(foot, scale(sub(top, foot), 0.8)), tie[1]);
  const middle = mix(tie, beside, 0.5);
  const loop = Array.from({ length: 13 }, (_, i) => {
    const b = (i / 12) * TAU;
    return add(middle, [
      Math.cos(b) * 0.055,
      0.008 * Math.sin(b * 2),
      Math.sin(b) * 0.055,
    ]);
  });
  timber(
    of,
    limbOf(loop, () => 0.007, { sides: 5, free: true }),
    R.straw,
    0,
  );
}
