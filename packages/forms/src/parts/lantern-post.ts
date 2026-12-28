// Turned timber or forged-iron lantern post with curved scroll bracket,
// glass lantern cage, and a real Lamp emission record that warms the night at
// age 0 and dims/extinguishes cleanly in decay.

import { TAU, type Vec3, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf, coneOf, cylinderOf, turnedOf } from "../bodies.ts";
import type { Age, Form, Lamp, Post } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { Paint, type Parts, TINT } from "../paint/paint.ts";
import { spread } from "../paint/touches.ts";
import { normalized } from "../paint/turns.ts";
import { Matrix4, Vector3 } from "../three.ts";
import { measureForm } from "./budget.ts";

export interface LanternPostAsked {
  readonly age: Age;
  readonly seed: number;
  /** Post height from ground to bracket crown in meters. */
  readonly height?: number;
  /** Forged iron or turned oak post. */
  readonly material?: "iron" | "timber";
  /** Lantern mount style: forged scroll arm, timber gallows, or finial crown. */
  readonly arm?: "scroll" | "gallows" | "crown";
  /** Nighttime lamp reach in meters at thriving age 0. */
  readonly reach?: number;
}

const DECAY = [0, 0.12, 0.38, 0.72, 1] as const;
const REACH_BY_AGE = [1, 0.92, 0.72, 0.44, 0] as const;
const LAMP_TONE = [0.34, 0.24, 0.1, -0.08, -0.3] as const;

/** Shared creeping moss/ivy collar part for aged posts (20 marks <= 64). */
function postMoss(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(20, draw)) {
    const s = lerp(0.14, 0.24, draw());
    marks.add({
      p: [x * 0.45, wobble(draw, 0.7), z * 0.45],
      n: normalized([x, 0.35, z]),
      dir: [wobble(draw, 0.8), -0.8, wobble(draw, 0.8)],
      w: s,
      h: s * 0.82,
      mark: oneOf([MARK.birch, MARK.ragged, MARK.leaves], draw),
      row: TINT,
      tone: -0.1 + wobble(draw, 0.1),
      ao: 0.85,
      face: 0.5,
      lift: 0.014,
      seed: draw(),
    });
  }
}

/** Shared warm lantern glow core kept neatly inside the glass housing (10 marks <= 64). */
function glowHalo(marks: Marks, draw: Draw): void {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    marks.add({
      p: [Math.cos(a) * 0.08, wobble(draw, 0.16), Math.sin(a) * 0.08],
      n: normalized([Math.cos(a), 0.2, Math.sin(a)]),
      dir: UP,
      w: lerp(0.1, 0.16, draw()),
      h: lerp(0.12, 0.18, draw()),
      mark: MARK.puff,
      row: TINT,
      tone: 0.28 + wobble(draw, 0.08),
      face: 1,
      lift: 0.005,
      seed: draw(),
    });
  }
}

interface PostSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly height: number;
  readonly postRow: number;
  readonly decay: number;
  readonly age: Age;
  readonly lean: Matrix4;
}

/** Lathe-turned / forged tapered shaft with moulded base plinth and collar rings. */
function buildShaft(spec: PostSpec, isIron: boolean): void {
  const { paint, height, postRow, lean } = spec;
  const rBase = isIron ? 0.14 : 0.16;
  const rShaft = isIron ? 0.062 : 0.095;
  const rTop = isIron ? 0.044 : 0.072;
  const outline: readonly (readonly [number, number])[] = [
    [rBase * 1.15, -0.45],
    [rBase * 1.15, 0.06],
    [rBase, 0.16],
    [rBase * 0.78, 0.42],
    [rShaft * 1.25, 0.5],
    [rShaft, 0.58],
    [lerp(rShaft, rTop, 0.5), height * 0.55],
    [rTop * 1.35, height * 0.58],
    [lerp(rShaft, rTop, 0.58), height * 0.62],
    [rTop, height - 0.12],
    [rTop * 1.45, height - 0.04],
    [rTop * 0.75, height + 0.08],
    [0.012, height + 0.24],
  ];
  paint.wood.add(
    turnedOf(outline, isIron ? 10 : 8),
    postRow,
    isIron ? 0.06 : -0.04,
    lean,
  );
  // Square stone plinth shoe at ground level.
  paint.built.box([0, -0.14, 0], [0.42, 0.58, 0.42], R.stone, -0.06);
}

/** Curved wrought-iron S-scroll bracket, timber gallows, or crown mount; returns lantern center in local frame. */
function buildBracket(
  spec: PostSpec,
  arm: "scroll" | "gallows" | "crown",
): Vec3 {
  const { paint, height, lean } = spec;
  if (arm === "crown") return [0, height + 0.34, 0];
  if (arm === "gallows") {
    const out = 0.68;
    paint.built.bar(
      [0, height - 0.06, -0.14],
      [0, height - 0.06, out + 0.06],
      [0.09, 0.09],
      R.timber,
      -0.02,
      lean,
    );
    paint.built.bar(
      [0, height - 0.56, 0.04],
      [0, height - 0.08, out * 0.62],
      [0.07, 0.07],
      R.timber,
      -0.04,
      lean,
    );
    paint.wood.bar(
      [0, height - 0.08, out],
      [0, height - 0.24, out],
      [0.024, 0.024],
      R.dark,
      0.08,
      lean,
    );
    return [0, height - 0.46, out];
  }
  // Graceful curved wrought-iron S-scroll arm + lower volute brace.
  const reach = 0.66;
  const upper: Vec3[] = [];
  const lower: Vec3[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const z = t * reach;
    const y = height - 0.14 + 0.22 * Math.sin(t * Math.PI * 1.15);
    upper.push([0, y, z]);
    const lz = t * reach * 0.78;
    const ly =
      height -
      0.62 +
      0.56 * Math.sin(t * Math.PI * 0.55) -
      0.08 * Math.sin(t * Math.PI * 2);
    lower.push([0, ly, lz]);
  }
  for (let i = 0; i < upper.length - 1; i++) {
    paint.wood.bar(
      upper[i] as Vec3,
      upper[i + 1] as Vec3,
      [0.032, 0.032],
      R.dark,
      0.08,
      lean,
    );
    paint.wood.bar(
      lower[i] as Vec3,
      lower[i + 1] as Vec3,
      [0.024, 0.024],
      R.dark,
      0.07,
      lean,
    );
  }
  // Small hanger rod under tip of scroll.
  const tip = upper.at(-1) as Vec3;
  paint.wood.bar(
    tip,
    [0, tip[1] - 0.16, tip[2]],
    [0.022, 0.022],
    R.dark,
    0.08,
    lean,
  );
  return [0, tip[1] - 0.36, tip[2]];
}

/** Tapered hexagonal iron cage, hood cap, glowing glass panes (or dark shards at age 4). */
function buildCage(spec: PostSpec, center: Vec3): void {
  const { paint, draw, age, decay, lean } = spec;
  const [cx, cy, cz] = center;
  const h = 0.38;
  const rTop = 0.15;
  const rBot = 0.11;
  // Pagoda hood cap + finial knob + bottom drip cup.
  paint.wood.add(
    coneOf(rTop * 1.45, 0.16, 6).shifted(cx, cy + h * 0.5 + 0.08, cz),
    R.dark,
    0.08,
    lean,
  );
  paint.wood.add(
    cylinderOf(0.03, 0.04, 0.09, 6).shifted(cx, cy + h * 0.5 + 0.19, cz),
    R.dark,
    0.1,
    lean,
  );
  paint.wood.add(
    cylinderOf(rBot * 1.15, rBot * 0.7, 0.07, 6).shifted(
      cx,
      cy - h * 0.5 - 0.03,
      cz,
    ),
    R.dark,
    0.06,
    lean,
  );
  // Four corner iron cage mullions.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    paint.wood.bar(
      [cx + cos * rBot, cy - h * 0.5, cz + sin * rBot],
      [cx + cos * rTop, cy + h * 0.5, cz + sin * rTop],
      [0.02, 0.02],
      R.dark,
      0.08,
      lean,
    );
  }
  // Glass core: warm R.lamp at age 0..3, dark broken slate at age 4 (extinguished).
  if (age >= 4) {
    const shard = boxOf(rBot * 0.9, h * 0.45, rBot * 0.9)
      .turnedZ(wobble(draw, 0.4))
      .shifted(cx, cy - h * 0.18, cz);
    paint.wood.add(shard, R.slate, -0.14, lean);
    return;
  }
  const glass = cylinderOf(rTop * 0.84, rBot * 0.84, h * 0.92, 6).shifted(
    cx,
    cy,
    cz,
  );
  paint.wood.add(glass, R.lamp, LAMP_TONE[age], lean);
  if (age <= 2) {
    const worldCenter = new Vector3(...center).applyMatrix4(lean).toArray();
    paint.part("parts/lantern-halo", age, glowHalo, {
      bag: "stains",
      p: worldCenter,
      turn: draw() * TAU,
      size: lerp(0.32, 0.22, decay),
      full: lerp(1, 0.45, decay),
      row: R.lamp,
      tone: LAMP_TONE[age] + wobble(draw, 0.04),
    });
  }
}

const POST_DEFAULTS = {
  height: 3.1,
  material: "iron",
  arm: "scroll",
  reach: 6.5,
} as const;

/** Creeping moss on shaft base and bracket when aging. */
function buildPostMoss(spec: PostSpec): void {
  const { paint, draw, height, decay, age, lean } = spec;
  if (age < 2) return;
  const tufts = age >= 4 ? 5 : 2;
  const topFrac = age >= 4 ? 0.82 : 0.4;
  for (let i = 0; i < tufts; i++) {
    const y = lerp(0.25, height * topFrac, draw());
    const p = new Vector3(0, y, 0).applyMatrix4(lean).toArray();
    paint.part("parts/post-moss", i % 4, postMoss, {
      bag: "leaves",
      p,
      turn: draw() * TAU,
      size: lerp(0.22, 0.38, decay),
      full: lerp(0.5, 1, decay),
      row: i % 2 === 0 ? R.moss : R.ivy,
      tone: -0.1,
    });
  }
}

/** Builds a lantern post sub-part with real Lamp emission that extinguishes at age 4. */
export function lanternPost(asked: LanternPostAsked, parts: Parts): Form {
  const { age, seed, height, material, arm, reach } = {
    ...POST_DEFAULTS,
    ...asked,
  };
  const draw = drawsFrom(seed * 191 + 43);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const lean = new Matrix4()
    .makeRotationZ(decay * wobble(draw, 0.22))
    .multiply(new Matrix4().makeRotationX(decay * wobble(draw, 0.14)));
  const isIron = material === "iron";
  const forgedH = height * lerp(0.96, 1.04, draw());
  const spec: PostSpec = {
    paint,
    draw,
    height: forgedH,
    postRow: isIron ? R.dark : R.timber,
    decay,
    age,
    lean,
  };
  buildShaft(spec, isIron);
  const localLantern = buildBracket(spec, arm);
  buildCage(spec, localLantern);
  buildPostMoss(spec);
  const lampPos = new Vector3(...localLantern).applyMatrix4(lean).toArray();
  const effectiveReach = reach * REACH_BY_AGE[age];
  const lamps: Lamp[] =
    effectiveReach > 0 ? [{ at: lampPos, reach: effectiveReach }] : [];
  const solids: Post[] = [{ at: [0, 0, 0], radius: 0.24, height: forgedH }];
  const size = measureForm([paint]);
  return {
    paints: [paint],
    ...size,
    sink: 0.45,
    solids,
    lamps,
    front: { at: [0, 0, size.radius + 1.1], turn: 0 },
  };
}
