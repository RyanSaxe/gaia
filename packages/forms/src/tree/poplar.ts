// A poplar: a tall narrow flame, widest a third of the way up.

import { TAU, type Vec3, add, clamp, lerp, oneOf, smooth } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { type Line, curve } from "../lines.ts";
import { polar } from "../shrub/growing.ts";
import type { Plan, Size } from "./dome.ts";
import type { Mass } from "./grow.ts";

const FORMS = ["narrow", "lean", "split", "full", "blown"] as const;
type Form = (typeof FORMS)[number];
const LEANS: Partial<Record<Form, number>> = { lean: 0.15, blown: 0.08 };
const WIDE: Partial<Record<Form, number>> = { full: 1.5, narrow: 0.82 };

/** The wind and the form that every flame of one tree shares. */
interface Blown {
  readonly draw: Draw;
  readonly form: Form;
  readonly H: number;
  /** The way the wind goes, and how far it bends the tree. */
  readonly blow: number;
  readonly lean: number;
}

interface Flame {
  readonly foot: Vec3;
  readonly high: number;
  readonly wide: number;
  readonly many: number;
}

/** One stem in leaf from its foot to its tip. */
function flame(
  { draw, form, H, blow, lean }: Blown,
  { foot, high: h, wide, many }: Flame,
): { readonly stem: Line; readonly masses: readonly Mass[] } {
  const first = draw() * TAU;
  const isBlown = form === "blown";
  const sway = (y: number): Vec3 => {
    const back = isBlown ? 0.07 * H * Math.sin((Math.PI * y) / H) : 0;
    return add(polar(blow, lean * (y / H) ** 1.6 - back, y), foot);
  };
  const waist = form === "full" ? 0.42 : 0.24;
  const twin = form === "split" ? 0.42 * wide : 0;
  const masses: Mass[] = [
    {
      c: add(sway(h * 0.94), polar(blow, twin)),
      r: [wide * 0.26, h * 0.075],
      full: 1,
    },
  ];
  if (twin > 0) {
    masses.push({
      c: add(sway(h * 0.76), polar(blow, -twin * 1.7)),
      r: [wide * 0.28, h * 0.09],
      full: 1,
    });
  }
  for (let i = 0; i < many; i++) {
    const f = i / (many - 1);
    const turn =
      f < waist
        ? 0.12 + (0.38 * f) / waist
        : 0.5 + (0.46 * (f - waist)) / (1 - waist);
    const bulge = 0.42 + 0.58 * Math.sin(Math.PI * clamp(turn)) ** 0.8;
    const w = wide * (WIDE[form] ?? 1) * bulge * (1 - 0.34 * f);
    const k = w * (0.7 + 0.12 * draw());
    const isFar = i % 2 === 1 || f > 0.8;
    const split = twin * smooth(0.35, 1, f) * (isFar ? 1 : -1.5);
    const o = w - k * 0.94 + 0.07 * w * draw();
    const at = add(sway(h * lerp(0.17, 0.87, f)), polar(first + i * 2.4, o));
    masses.push({
      c: add(at, polar(blow, split)),
      r: [k, Math.max(k * 1.7, h * 0.13)],
      full: 1,
    });
  }
  const stem = curve(
    [0, 0.3, 0.62, 0.95].map((t) => sway(h * t)),
    34,
  );
  return { stem, masses };
}

export function poplar(
  draw: Draw,
  { weight, H, W }: Size,
  isParted: boolean,
): Plan {
  const form = oneOf(FORMS, draw);
  const lean = (LEANS[form] ?? 0.012) * H;
  const blow = draw() * TAU;
  const wind = { draw, form, H, blow, lean };
  const many = [4, 8, 15, 20, 24][weight] as number;
  const flames = [flame(wind, { foot: [0, 0, 0], high: H, wide: W, many })];
  // The greatest is the last of a row, with younger ones that sprang from its roots.
  if (weight > 2 || isParted) {
    const kids =
      Math.max(0, weight - 3) + (draw() < 0.6 ? 1 : 0) + Number(isParted);
    for (let i = 0; i < kids; i++) {
      const a = blow + 1.2 + (i > 0 ? Math.PI : 0) + 0.4 * draw();
      const foot = polar(a, W * (1.2 + 0.5 * draw()));
      const tall = isParted && i === 0 ? 1.25 : 1;
      const high = H * (0.5 + 0.26 * draw()) * tall;
      flames.push(flame(wind, { foot, high, wide: W * 0.72, many: 9 }));
    }
  }
  return {
    stems: flames.map(({ stem }) => stem),
    masses: flames.flatMap(({ masses }) => masses),
    girth: 0.021 * H * ([0.55, 0.75, 0.95, 1.1, 1.25][weight] as number),
    roots: 1.3,
    habit: { from: 0.1, lift: -0.08, sway: 0.03, stem: 0.8, rise: 2.4 },
    lobes: 4,
    tight: 0.42,
  };
}
