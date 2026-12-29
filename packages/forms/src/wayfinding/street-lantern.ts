// Street lantern: forged-iron or turned-timber lantern post grounded on a
// cobbled stone pad with a hanging wayside sign or flower basket at larger
// weights, warm night Lamp glow, and mossy dark-shard decay at age 4.

import {
  type Stream,
  TAU,
  type Vec3,
  drawsFrom,
  lerp,
  oneOf,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { cylinderOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { mountPart } from "../parts/budget.ts";
import { lanternPost } from "../parts/lantern-post.ts";
import { Matrix4, Vector3 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  flowerTuft,
  layCobblePad,
  leafSpray,
  mossCushion,
  finishFixture,
} from "./shared.ts";

export interface StreetLanternAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
  readonly material?: "iron" | "timber";
  readonly arm?: "scroll" | "gallows" | "crown";
}

const POST_DECAY = [0, 0.12, 0.38, 0.72, 1] as const;

/** Matches lanternPost's internal lean matrix so mounted brackets stay flush on the shaft. */
function postLeanFor(seed: number, age: Age): Matrix4 {
  const draw = drawsFrom(seed * 191 + 43);
  const decay = POST_DECAY[age];
  return new Matrix4()
    .makeRotationZ(decay * wobble(draw, 0.22))
    .multiply(new Matrix4().makeRotationX(decay * wobble(draw, 0.14)));
}

/** Hanging timber wayside plaque suspended from the shaft (drops onto the cobbles at age 4). */
function buildHangingSign(
  paint: Paint,
  draw: Draw,
  height: number,
  age: Age,
  decay: number,
  postLean: Matrix4,
): void {
  if (age >= 4) {
    const fallenPose = new Matrix4()
      .makeTranslation(0.24, 0.055, -0.34)
      .multiply(new Matrix4().makeRotationY(0.45 + wobble(draw, 0.3)))
      .multiply(new Matrix4().makeRotationZ(Math.PI / 2 - 0.12));
    paint.built.box([0, 0, 0], [0.045, 0.24, 0.44], R.timber, -0.1, {
      pose: fallenPose,
    });
    return;
  }
  const y = height - 0.82;
  const z = -0.34;
  const roll = decay * wobble(draw, 0.2);
  paint.wood.bar(
    [0, y + 0.16, 0],
    [0, y + 0.16, z - 0.18],
    [0.025, 0.025],
    R.dark,
    0.06,
    postLean,
  );
  const pivot: Vec3 = new Vector3(0, y + 0.16, z)
    .applyMatrix4(postLean)
    .toArray();
  const axis: Vec3 = new Vector3(0, 0, 1)
    .transformDirection(postLean)
    .toArray();
  const signPart = paint.moving({
    kind: "sway",
    pivot,
    axis,
    amp: 0.085,
    speed: 1.45,
    phase: draw() * TAU,
  });
  for (const dz of [-0.14, 0.14]) {
    signPart.wood.bar(
      [0, y + 0.16, z + dz],
      [0, y + 0.11, z + dz],
      [0.016, 0.016],
      R.dark,
      0.06,
      postLean,
    );
  }
  signPart.built.box(
    [0, y, z],
    [0.045, 0.24, 0.44],
    R.timber,
    0.02 - decay * 0.08,
    { roll, pose: postLean },
  );
  signPart.built.box([0.026, y, z], [0.008, 0.17, 0.34], R.cream, 0.04, {
    roll,
    pose: postLean,
  });
  signPart.built.box([-0.026, y, z], [0.008, 0.17, 0.34], R.cream, 0.04, {
    roll,
    pose: postLean,
  });
}

/** Hanging woven basket with trailing leaves and blossoms (zero dark cores), flush with shaft lean. */
function buildFlowerBasket(
  paint: Paint,
  draw: Draw,
  height: number,
  age: Age,
  bloomRow: number,
  postLean: Matrix4,
): void {
  if (age >= 4) return;
  const y = height - 0.72;
  const x = 0.34;
  paint.wood.bar(
    [0, y + 0.22, 0],
    [x + 0.04, y + 0.22, 0],
    [0.024, 0.024],
    R.dark,
    0.08,
    postLean,
  );
  paint.wood.bar(
    [x, y + 0.22, 0],
    [x, y + 0.06, 0],
    [0.014, 0.014],
    R.dark,
    0.06,
    postLean,
  );
  const pot = cylinderOf(0.14, 0.08, 0.15, 8).shifted(x, y, 0);
  paint.wood.add(pot, R.thatch, -0.04, postLean);
  const full = lerp(1, 0.35, age / 3);
  const leafPos = new Vector3(x, y + 0.08, 0).applyMatrix4(postLean).toArray();
  paint.part("fixture/leaf-spray", 0, leafSpray, {
    bag: "leaves",
    p: leafPos,
    turn: draw() * TAU,
    size: 0.28,
    full,
    row: R.leaf,
    tone: 0.02,
  });
  if (age <= 2) {
    const bloomPos = new Vector3(x, y + 0.06, 0)
      .applyMatrix4(postLean)
      .toArray();
    paint.part("fixture/flower-tuft", 1, flowerTuft, {
      bag: "bloom",
      p: bloomPos,
      turn: draw() * TAU,
      size: 0.34,
      full,
      row: bloomRow,
      tone: 0.06,
    });
  }
}

/** Builds a wayside street lantern anchored on a cobbled kerb pad. */
export function streetLantern(asked: StreetLanternAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("street-lantern").next() * 1e6);
  const draw = drawsFrom(seed * 73 + 19);
  const paint = new Paint(parts);
  const solids: (Post | Block)[] = [];
  const lamps: Lamp[] = [];
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const material = asked.material ?? (draw() < 0.65 ? "iron" : "timber");
  const arm = asked.arm ?? (material === "iron" ? "scroll" : "gallows");
  const height = 2.95 * scale;
  const reach = lerp(5.2, 8.2, weight / 4);
  const postForm = lanternPost(
    { age, seed, height, material, arm, reach },
    parts,
  );
  mountPart({ paint, parts, solids, lamps }, postForm, [0, 0, 0], 0);
  const postLean = postLeanFor(seed, age);
  const padR = 0.62 * scale;
  layCobblePad(paint, draw, padR, decay);
  const bloomRow = oneOf([R.coral, R.rose, R.gold, R.sky], draw);
  if (weight >= 2) buildHangingSign(paint, draw, height, age, decay, postLean);
  if (weight >= 3) {
    buildFlowerBasket(paint, draw, height, age, bloomRow, postLean);
  }
  if (age >= 2) {
    for (let i = 0; i < (age >= 4 ? 4 : 2); i++) {
      const a = draw() * TAU;
      paint.part("fixture/moss-cushion", i % 6, mossCushion, {
        bag: "leaves",
        p: [Math.cos(a) * 0.24, 0.14 + draw() * 0.18, Math.sin(a) * 0.24],
        turn: draw() * TAU,
        size: lerp(0.18, 0.3, decay),
        full: lerp(0.5, 1, decay),
        row: R.moss,
        tone: -0.08,
      });
    }
  }
  dressFoot(paint, draw, padR, age, 4 + weight * 2, bloomRow);
  return finishFixture(paint, weight, solids, {
    sink: 0.45,
    lamps,
    frontPad: 1.1,
  });
}
