// Carved milestone and crossroads post: domed dressed-stone wayside milestone
// seated on a cobbled pad beside a timber signpost with color-coded finger arms.

import { type Stream, TAU, type Vec3, drawsFrom, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { coneOf, cylinderOf } from "../bodies.ts";
import type { Age, Form, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { STONE_HUES, type StoneHue } from "../parts/budget.ts";
import { Matrix4, Vector3 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  layCobblePad,
  mossCushion,
  roughBlock,
} from "./shared.ts";

export interface MilestoneAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
  readonly stone?: StoneHue;
}

const ARM_COLORS = [R.cream, R.sky, R.ochre, R.coral] as const;

/** Carved dressed-stone milestone with arched crown and chiseled distance bands. */
function buildMilestoneStone(
  paint: Paint,
  draw: Draw,
  at: Vec3,
  scale: number,
  stone: StoneHue,
  age: Age,
  decay: number,
): Post {
  const hue = STONE_HUES[stone];
  const h = 0.88 * scale;
  const w = 0.44 * scale;
  const d = 0.28 * scale;
  const pose = new Matrix4()
    .makeTranslation(...at)
    .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.16)))
    .multiply(new Matrix4().makeRotationY(0.18));
  // Plinth shoe + upright monolith body.
  roughBlock(
    paint,
    draw,
    pose.clone().multiply(new Matrix4().makeTranslation(0, 0.07, 0)),
    [w * 1.24, 0.18, d * 1.3],
    hue.main,
    hue.tone - 0.06,
    0.03,
    0.08,
  );
  roughBlock(
    paint,
    draw,
    pose.clone().multiply(new Matrix4().makeTranslation(0, h * 0.46, 0)),
    [w, h * 0.78, d],
    hue.trim,
    hue.tone + 0.02,
    0.035 + decay * 0.02,
    0.06,
  );
  // Domed semicircular crown cap.
  const crown = cylinderOf(w * 0.49, w * 0.49, d * 0.96, 12)
    .turnedX(Math.PI / 2)
    .shifted(0, h * 0.84, 0);
  paint.wood.add(crown, hue.trim, hue.tone + 0.04, pose);
  // Carved recessed inscription bands transformed with stone monolith lean and turn.
  const faceN = new Vector3(0, 0, 1)
    .transformDirection(pose)
    .normalize()
    .toArray();
  const faceDir = new Vector3(1, 0, 0)
    .transformDirection(pose)
    .normalize()
    .toArray();
  for (let row = 0; row < 3; row++) {
    const ly = h * (0.68 - row * 0.14);
    const bandPos = new Vector3(0, ly, d * 0.54).applyMatrix4(pose).toArray();
    paint.bags.solids.add({
      p: bandPos,
      n: faceN,
      dir: faceDir,
      w: w * (row === 0 ? 0.34 : 0.26),
      h: 0.018,
      mark: MARK.streak,
      row: R.dark,
      tone: 0.06,
      face: 0,
      lift: 0.012,
      seed: draw(),
    });
  }
  if (age >= 2) {
    const crownMoss = new Vector3(0, h * 0.96, 0).applyMatrix4(pose).toArray();
    paint.part("fixture/moss-cushion", 2, mossCushion, {
      bag: "leaves",
      p: crownMoss,
      turn: draw() * TAU,
      size: lerp(0.18, 0.32, decay) * scale,
      full: lerp(0.45, 1, decay),
      row: draw() < 0.65 ? R.moss : R.lichen,
      tone: -0.06,
    });
  }
  return { at, radius: w * 0.65, height: h };
}

/** One wooden directional finger arm pointing outward from the signpost. */
function addSignArm(
  paint: Paint,
  draw: Draw,
  postPose: Matrix4,
  y: number,
  yaw: number,
  length: number,
  colorRow: number,
  decay: number,
): void {
  const sag = decay * wobble(draw, 0.22);
  const armPose = postPose
    .clone()
    .multiply(new Matrix4().makeTranslation(0, y, 0))
    .multiply(new Matrix4().makeRotationY(yaw))
    .multiply(new Matrix4().makeRotationZ(sag));
  // Main wooden blade.
  paint.built.box([length * 0.5, 0, 0], [length, 0.16, 0.036], R.timber, 0.02, {
    pose: armPose,
  });
  // Color-coded painted tip band & arrow point.
  const tipColor = decay > 0.85 ? R.bone : colorRow;
  paint.built.box(
    [length * 0.72, 0, 0],
    [length * 0.44, 0.14, 0.042],
    tipColor,
    0.03,
    {
      pose: armPose,
    },
  );
  const arrow = coneOf(0.11, 0.18, 4)
    .turnedZ(-Math.PI / 2)
    .shifted(length + 0.06, 0, 0);
  paint.wood.add(arrow, tipColor, 0.04, armPose);
}

/** Timber crossroads post with pointed finial and 2..4 directional arms. */
function buildSignpost(
  paint: Paint,
  draw: Draw,
  at: Vec3,
  weight: Weight,
  age: Age,
  decay: number,
): Post {
  const scale = WEIGHT_SCALE[weight];
  const postH = 2.45 * scale;
  const pose = new Matrix4()
    .makeTranslation(...at)
    .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.2)));
  paint.built.bar(
    [0, -0.35, 0],
    [0, postH, 0],
    [0.13, 0.13],
    R.timber,
    -0.05,
    pose,
  );
  paint.wood.add(
    coneOf(0.11, 0.18, 4).shifted(0, postH + 0.08, 0),
    R.timber,
    0.04,
    pose,
  );
  // Stone collar plinth at the post foot.
  roughBlock(
    paint,
    draw,
    new Matrix4().makeTranslation(at[0], 0.09, at[2]),
    [0.34, 0.24, 0.34],
    R.stone,
    -0.04,
    0.03,
    0.08,
  );
  const arms = Math.min(4, 2 + Math.floor((weight + 1) / 2));
  for (let i = 0; i < arms; i++) {
    const fallen = age >= 4 && i === arms - 1;
    const armLen = lerp(0.62, 0.86, draw()) * scale;
    const row = ARM_COLORS[i % ARM_COLORS.length] as number;
    if (fallen) {
      const groundPose = new Matrix4()
        .makeTranslation(at[0] + 0.42, 0.05, at[2] + 0.36)
        .multiply(new Matrix4().makeRotationY(draw() * TAU))
        .multiply(new Matrix4().makeRotationX(Math.PI / 2 - 0.15));
      paint.built.box([0, 0, 0], [armLen, 0.15, 0.036], R.timber, -0.1, {
        pose: groundPose,
      });
      continue;
    }
    const y = postH - 0.24 - i * 0.22;
    const yaw = i * 1.65 + wobble(draw, 0.35);
    addSignArm(paint, draw, pose, y, yaw, armLen, row, decay);
  }
  return { at, radius: 0.18, height: postH };
}

/** Builds a carved stone milestone and color-coded crossroads signpost. */
export function milestone(asked: MilestoneAsked, parts: Parts): Form {
  const { weight, age, rand, stone = "honey" } = asked;
  const seed = Math.floor(rand.fork("milestone").next() * 1e6);
  const draw = drawsFrom(seed * 101 + 23);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const padR = 0.98 * scale;
  layCobblePad(paint, draw, padR, decay);
  const stoneSolid = buildMilestoneStone(
    paint,
    draw,
    [-0.36 * scale, 0, 0.22 * scale],
    scale,
    stone,
    age,
    decay,
  );
  const postSolid = buildSignpost(
    paint,
    draw,
    [0.34 * scale, 0, -0.16 * scale],
    weight,
    age,
    decay,
  );
  dressFoot(paint, draw, padR, age, 6 + weight * 2, R.sun);
  return finishFixture(paint, weight, [stoneSolid, postSolid], {
    sink: 0.05,
    drape: 0.5,
  });
}
