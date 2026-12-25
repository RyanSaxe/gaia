// The small trees that nobody walks up to: on the hillside at the land's end and in
// the woods beyond it. Every mass of leaves sits at the end of a limb, every limb
// leaves a stem, and the stems run up through the crown and end as twigs in its top,
// so nothing is ever left hanging in the air.

import {
  type Line,
  R,
  curve,
  fork,
  limbOf,
  normalized,
  pointOn,
} from "@gaia/forms";
import {
  TAU,
  type Vec3,
  add,
  along,
  lerp,
  mix,
  scale,
  sub,
} from "@gaia/numbers";

interface Habit {
  /** Height of the tree the nursery grows, in meters. */
  readonly h: number;
  /** Stems from one foot, and how far the outer ones lean, against their height. */
  readonly stems: number;
  readonly lean: number;
  /** Where on the stem the lowest limb leaves, 0 to 1, and how many limbs there are. */
  readonly from: number;
  readonly limbs: number;
  /** How far limbs reach a share `f` of the way up the crown, against the height, and how much they rise on the way, against that reach. */
  readonly reach: (f: number) => number;
  readonly rise: number;
  /** Half the width of a mass of leaves against the height of the tree, and its own height against that. */
  readonly mass: number;
  readonly deep: number;
  /** Half the thickness of a stem at its foot, against its height. */
  readonly girth: number;
  readonly row: number;
  readonly tone: number;
}

/** How far a limb reaches that is longest in the middle of the crown. */
const rounded =
  (long: number, from: number) =>
  (f: number): number =>
    long * Math.sin(Math.PI * (from + 0.62 * f));

export const HABITS = {
  oak: {
    h: 8.6,
    stems: 1,
    lean: 0.05,
    from: 0.3,
    limbs: 11,
    reach: rounded(0.44, 0.3),
    rise: 0.42,
    mass: 0.15,
    deep: 0.72,
    girth: 0.03,
    row: R.bark,
    tone: -0.12,
  },
  lime: {
    h: 10.6,
    stems: 1,
    lean: 0.04,
    from: 0.24,
    limbs: 12,
    reach: rounded(0.26, 0.26),
    rise: 0.7,
    mass: 0.115,
    deep: 0.85,
    girth: 0.02,
    row: R.bark,
    tone: -0.12,
  },
  birch: {
    h: 10.4,
    stems: 3,
    lean: 0.13,
    from: 0.2,
    limbs: 14,
    reach: (f) => 0.18 * (1.12 - f) ** 0.6,
    rise: 0.6,
    mass: 0.105,
    deep: 0.85,
    girth: 0.0105,
    row: R.white,
    tone: -0.2,
  },
  hazel: {
    h: 6,
    stems: 3,
    lean: 0.2,
    from: 0.2,
    limbs: 11,
    reach: rounded(0.23, 0.22),
    rise: 0.8,
    mass: 0.135,
    deep: 0.85,
    girth: 0.0125,
    row: R.bark,
    tone: -0.13,
  },
} as const satisfies Record<string, Habit>;

type Draw = () => number;
type Thickness = (t: number) => number;

/** A mass of leaves: its middle, which is the end of a limb or a place on a stem, and its half axes. */
export interface Mass {
  readonly c: Vec3;
  readonly r: Vec3;
}

export interface Bough {
  readonly surface: ReturnType<typeof limbOf>["surface"];
  readonly row: number;
  readonly tone: number;
  /** The height of its upper end. */
  readonly top: number;
}

export interface Frame {
  readonly wood: readonly Bough[];
  readonly masses: readonly Mass[];
}

interface Stem {
  readonly line: Line;
  readonly thick: Thickness;
}

/** Everything about one tree that its parts share. */
interface Growing {
  readonly draw: Draw;
  readonly habit: Habit;
  readonly foot: Vec3;
  readonly h: number;
  /** How round a stem is. A limb has fewer sides. */
  readonly sides: number;
  /** The way the first limb looks. */
  readonly turn: number;
}

function stemsOf({ draw, habit, foot, h, sides, turn }: Growing): Stem[] {
  const bow = (draw() - 0.5) * 0.05 * h;
  return Array.from({ length: habit.stems }, (_, i) => {
    const isFirst = i === 0;
    const tall = h * (isFirst ? 0.96 : lerp(0.7, 0.88, draw()));
    const a = turn + (i * TAU) / habit.stems + 0.6 * (draw() - 0.5);
    const out = tall * habit.lean * (isFirst ? 0.35 : 1);
    const gap = habit.stems > 1 ? 0.016 * h : 0;
    const points = [-0.04, 0.3, 0.65, 1].map((t): Vec3 => {
      const far = gap + out * Math.max(0, t) ** 1.2;
      return add(
        [
          Math.cos(a) * far + bow * Math.sin(Math.PI * t),
          tall * t,
          Math.sin(a) * far,
        ],
        foot,
      );
    });
    const k = tall * habit.girth * (isFirst ? 1 : 0.8);
    return {
      line: curve(points, sides + 2),
      thick: (t): number =>
        k * (0.1 + 0.9 * (1 - t) ** 0.85 + 0.35 * Math.exp(-t * 22)),
    };
  });
}

/** Grows the wood of one tree, `h` meters tall from `foot`, and says where its leaves go. */
export function frameOf(
  draw: Draw,
  habit: Habit,
  foot: Vec3,
  h: number,
  sides: number,
): Frame {
  const wood: Bough[] = [];
  const masses: Mass[] = [];
  const growing = { draw, habit, foot, h, sides, turn: draw() * TAU };
  const stems = stemsOf(growing);
  const lay = (
    line: Line,
    thick: Thickness,
    round: number,
    row: number,
    tone: number,
  ): void => {
    const { surface } = limbOf(line, thick, { sides: round });
    const top = (line.at(-1) as Vec3)[1] - foot[1];
    wood.push({ surface, row, tone, top });
  };
  const mass = (c: Vec3, size: number): void => {
    const k = h * habit.mass * size;
    masses.push({ c, r: [k, k * habit.deep, k] });
  };
  /** Wood runs on through the leaves it carries and ends just under the outermost. */
  const through = (from: Vec3, c: Vec3, size: number): Vec3 =>
    along(c, normalized(sub(c, from)), 0.6 * h * habit.mass * size);
  for (const { line, thick } of stems) {
    lay(line, thick, sides, habit.row, habit.tone);
    // Leaves along the stem itself close the middle of the crown, and its tip ends in them.
    mass(pointOn(line, 0.97), 0.8);
    for (const t of [0.8, 0.62]) {
      if (t <= habit.from + 0.2) continue;
      const stray = (): number => (draw() - 0.5) * 0.05 * h;
      mass(add(pointOn(line, t), [stray(), 0, stray()]), 0.95);
    }
  }
  const thin = Math.max(3, sides - 2);
  // The outer wood of a birch is dark, as young twigs are.
  const isPale = habit.row === R.white;
  const twig = isPale ? R.bark : habit.row;
  for (let i = 0; i < habit.limbs; i++) {
    const f = (i + 0.5 * draw()) / habit.limbs;
    const stem = stems[i % stems.length] as Stem;
    const t = lerp(habit.from, 0.92, f);
    const a = growing.turn + i * 2.39996 + 0.5 * (draw() - 0.5);
    const out = h * habit.reach(f) * lerp(0.72, 1.12, draw());
    const at = pointOn(stem.line, t);
    const size = lerp(0.72, 1.2, draw());
    const end = add(at, [
      Math.cos(a) * out,
      habit.rise * out * lerp(0.7, 1.1, draw()),
      Math.sin(a) * out,
    ]);
    const arm = fork(draw, stem.line, t, through(at, end, size), {
      lift: 0.12,
      sway: 0.06,
      steps: sides,
    });
    const w = 0.62 * stem.thick(t);
    lay(
      arm,
      (u) => w * (0.2 + 0.8 * (1 - u) ** 0.8),
      thin,
      i % 3 > 0 ? twig : habit.row,
      habit.tone - 0.03,
    );
    mass(end, size);
    // A twig to the other side halfway out, with a smaller mass, so a limb is in leaf along its length.
    const b = a + (i % 2 === 1 ? 0.9 : -0.9);
    const from = pointOn(arm, 0.55);
    const side = add(from, scale([Math.cos(b), 0.55, Math.sin(b)], 0.55 * out));
    lay(
      [
        from,
        add(mix(from, side, 0.5), [0, 0.06 * out, 0]),
        through(from, side, 0.78),
      ],
      (u) => 0.45 * w * (1 - 0.6 * u),
      3,
      twig,
      habit.tone - 0.04,
    );
    mass(side, 0.78);
  }
  return { wood, masses };
}
