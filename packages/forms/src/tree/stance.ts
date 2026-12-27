// How a tree grew bends what it was planned to be: drawn up, blown over, or
// parted at the root.

import { TAU, type Vec3, add, along } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import type { Line } from "../lines.ts";
import { normalized } from "../paint/turns.ts";
import type { Plan } from "./dome.ts";
import { atHeight } from "./growth.ts";
import type { Mass } from "./grow.ts";
import type { Stance } from "./natures.ts";

/** Moves every place of a plan. */
const moved = (plan: Plan, move: (p: Vec3) => Vec3): Plan => ({
  ...plan,
  stems: plan.stems.map((line) => line.map(move)),
  masses: plan.masses.map((mass) => ({ ...mass, c: move(mass.c) })),
});

function reaching(plan: Plan, H: number): Plan {
  const drawn = moved(plan, ([x, y, z]) => [
    x * 0.76,
    y * 1.14 + 0.03 * H * Math.min(1, y / (0.3 * H)),
    z * 0.76,
  ]);
  return {
    ...drawn,
    masses: drawn.masses.map((mass) => ({
      ...mass,
      r: [mass.r[0] * 0.86, mass.r[1] * 1.04],
    })),
    girth: plan.girth * 0.92,
  };
}

function leaning(plan: Plan, draw: Draw, H: number): Plan {
  const a = draw() * 0.9 - 0.45;
  const k = 0.2 + 0.1 * draw();
  return moved(plan, ([x, y, z]) => {
    const f = Math.max(0, y) / H;
    const o = k * H * f ** 1.35;
    return [x + Math.cos(a) * o, y * (1 - 0.05 * f), z + Math.sin(a) * o];
  });
}

/** The stems of a tree that parted at the root, from the one that was planned. */
function several(plan: Plan, draw: Draw, H: number): readonly Line[] {
  const many = 2 + (draw() < 0.45 ? 1 : 0);
  const first = draw() * TAU;
  const base = plan.stems[0] as Line;
  return Array.from({ length: many }, (_, i) => {
    const a = first + (i * TAU) / many + (draw() - 0.5) * 0.5;
    const s = i > 0 ? 0.8 + 0.15 * draw() : 1;
    const apart = H * 0.17 * (plan.apart ?? 1);
    return base.map(([x, y, z], j): Vec3 => {
      const f = j / (base.length - 1);
      const o = plan.girth * (0.75 + 0.3 * i) + apart * f ** 1.35;
      const side = i % 2 === 0 ? 1 : -1;
      return [x * side + Math.cos(a) * o, y * s, z + Math.sin(a) * o];
    });
  });
}

function parted(plan: Plan, draw: Draw, H: number): Plan {
  const stems = several(plan, draw, H);
  // Every stem carries a head of its own, so none ends bare inside another's crown.
  const [wide, high] = plan.masses.reduce<Mass["r"]>(
    (most, { r }) => (r[0] > most[0] ? r : most),
    [0, 0],
  );
  const tint = plan.masses[0]?.tint;
  const heads = stems.map((line): Mass => {
    const end = line.at(-1) as Vec3;
    const out = along(end, normalized(atHeight(end, 0)), 0.25 * wide);
    return {
      c: add(out, [0, 0.7 * high, 0]),
      r: [wide * 0.92, high * 0.95],
      full: 1,
      ...(tint === undefined ? {} : { tint }),
    };
  });
  const maxStemTop = Math.max(...stems.map((line) => (line.at(-1) as Vec3)[1]));
  const maxY = maxStemTop + 0.85 * high;
  const clamped = plan.masses.map((mass): Mass =>
    mass.c[1] > maxY ? { ...mass, c: atHeight(mass.c, maxY) } : mass,
  );
  return {
    ...plan,
    girth: plan.girth * (plan.stout === undefined ? 0.74 : 0.64),
    roots: plan.roots * 0.6,
    masses: [...clamped, ...heads],
    stems,
  };
}

export function grownAs(
  stance: Stance,
  plan: Plan,
  draw: Draw,
  H: number,
): Plan {
  if (stance === "reaching") return reaching(plan, H);
  if (stance === "leaning") return leaning(plan, draw, H);
  return stance === "parted" ? parted(plan, draw, H) : plan;
}
