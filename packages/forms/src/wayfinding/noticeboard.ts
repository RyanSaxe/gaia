// Noticeboard and postbox: shingled oak bulletin board with pinned painted
// paper notices and wax seals, beside a stand-alone timber village postbox.

import { type Stream, TAU, clamp, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf } from "../bodies.ts";
import type { Age, Block, Form, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { Matrix4, Vector3 } from "../three.ts";
import {
  DECAY,
  WEIGHT_SCALE,
  dressFoot,
  finishFixture,
  layCobblePad,
  mossCushion,
} from "./shared.ts";

export interface NoticeboardAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

const PAPER_ROWS = [R.white, R.cream, R.ochre, R.sky, R.rosy] as const;

/** Two oak posts, knee braces, backing board, and framed moulding. */
function buildBoardFrame(
  paint: Paint,
  draw: Draw,
  w: number,
  h: number,
  boardY: number,
  decay: number,
  lean: Matrix4,
): void {
  const halfW = w * 0.5;
  for (const side of [-1, 1]) {
    paint.built.bar(
      [side * halfW, -0.35, 0],
      [side * halfW, boardY + h * 0.5 + 0.16, 0],
      [0.11, 0.11],
      R.timber,
      -0.06,
      lean,
    );
    paint.built.bar(
      [side * halfW, boardY - h * 0.5 - 0.14, 0],
      [side * (halfW - 0.28), boardY - h * 0.5, 0],
      [0.065, 0.065],
      R.timber,
      -0.04,
      lean,
    );
  }
  // Recessed cork/plank backing board.
  paint.built.box([0, boardY, 0], [w - 0.08, h, 0.055], R.earth, -0.1, {
    pose: lean,
  });
  // Top & bottom trim rails.
  for (const sy of [-1, 1]) {
    paint.built.box(
      [0, boardY + sy * (h * 0.5 + 0.04), 0],
      [w + 0.14, 0.08, 0.095],
      R.timber,
      -0.02 + wobble(draw, 0.04),
      { pose: lean },
    );
  }
  // Little front chalk/parcel ledge beneath the board.
  if (decay < 0.9 || draw() > 0.3) {
    paint.built.box(
      [0, boardY - h * 0.5 - 0.06, 0.08],
      [w + 0.08, 0.045, 0.14],
      R.timber,
      0.02,
      { pose: lean },
    );
  }
}

/** Adds roof moss cushions on weathered noticeboard roofs. */
function addRoofMoss(
  paint: Paint,
  draw: Draw,
  roofW: number,
  ridgeY: number,
  age: Age,
  decay: number,
  lean: Matrix4,
): void {
  if (age < 2) return;
  const count = age >= 4 ? 5 : 2;
  for (let i = 0; i < count; i++) {
    const p = new Vector3(
      wobble(draw, roofW * 0.72),
      ridgeY - 0.06,
      wobble(draw, 0.24),
    )
      .applyMatrix4(lean)
      .toArray();
    paint.part("fixture/moss-cushion", i % 6, mossCushion, {
      bag: "leaves",
      p,
      turn: draw() * TAU,
      size: lerp(0.16, 0.3, decay),
      full: lerp(0.45, 1, decay),
      row: R.moss,
      tone: -0.08,
    });
  }
}

/** Pitched shingled wooden roof hood overhanging the noticeboard. */
function buildRoofHood(
  paint: Paint,
  draw: Draw,
  w: number,
  eaveY: number,
  age: Age,
  decay: number,
  lean: Matrix4,
): void {
  const roofW = w + 0.44;
  const cols = Math.max(5, Math.round(roofW / 0.22));
  const pitch = 0.46;
  const ridgeY = eaveY + 0.34;
  paint.built.bar(
    [-roofW * 0.5, ridgeY, 0],
    [roofW * 0.5, ridgeY, 0],
    [0.075, 0.075],
    R.timber,
    -0.05,
    lean,
  );
  for (const side of [-1, 1]) {
    for (let course = 0; course < 3; course++) {
      const step = (course + 0.5) / 3;
      const z = side * lerp(0.08, 0.42, step);
      const y = lerp(ridgeY - 0.03, eaveY - 0.02, step);
      for (let i = 0; i < cols; i++) {
        if (age >= 4 && draw() < 0.24) continue;
        const u = lerp(-roofW * 0.47, roofW * 0.47, (i + 0.5) / cols);
        const tiltX = side * pitch + decay * wobble(draw, 0.12);
        const pose = lean
          .clone()
          .multiply(new Matrix4().makeTranslation(u, y, z))
          .multiply(new Matrix4().makeRotationX(tiltX))
          .multiply(new Matrix4().makeRotationZ(wobble(draw, 0.04)));
        const row = age >= 3 && draw() < 0.3 ? R.lichen : R.clay;
        paint.wood.add(
          boxOf((roofW / cols) * 0.96, 0.032, 0.18),
          row,
          -0.04 + wobble(draw, 0.1) - decay * 0.06,
          pose,
        );
      }
    }
  }
  addRoofMoss(paint, draw, roofW, ridgeY, age, decay, lean);
}

/** Pinned painted paper notes on the board, plus fallen curled sheets at high age. */
function buildNotes(
  paint: Paint,
  draw: Draw,
  w: number,
  h: number,
  boardY: number,
  weight: Weight,
  age: Age,
  decay: number,
  lean: Matrix4,
): void {
  const count = Math.round((5 + weight * 2) * lerp(1, 0.35, decay));
  for (let i = 0; i < count; i++) {
    const nx = wobble(draw, w * 0.74);
    const ny = boardY + wobble(draw, h * 0.68);
    const nw = lerp(0.14, 0.24, draw());
    const nh = lerp(0.16, 0.28, draw());
    const roll = wobble(draw, 0.1 + decay * 0.28);
    const row = age >= 4 ? R.bone : oneOf(PAPER_ROWS, draw);
    const tone = age >= 4 ? -0.08 : 0.04 + wobble(draw, 0.06);
    const paper = boxOf(nw, nh, 0.008, 2, 3, 1)
      .withFlex(([px, py]) => {
        const down = clamp((nh * 0.5 - py) / nh);
        if (down < 0.15) return 0;
        const corner = clamp(Math.abs(px) / (nw * 0.5));
        return down ** 1.4 * lerp(0.06, 0.1, corner);
      })
      .turnedZ(roll)
      .shifted(nx, ny, 0.035);
    paint.built.add(paper, row, tone, lean);
    // Tiny wax seal pin + handwritten ink line streaks transformed with board lean.
    const pinPos = new Vector3(nx, ny + nh * 0.36, 0.048)
      .applyMatrix4(lean)
      .toArray();
    const boardN = new Vector3(0, 0, 1)
      .transformDirection(lean)
      .normalize()
      .toArray();
    const boardX = new Vector3(1, 0, 0)
      .transformDirection(lean)
      .normalize()
      .toArray();
    paint.bags.solids.add({
      p: pinPos,
      n: boardN,
      dir: boardX,
      w: 0.022,
      h: 0.022,
      mark: MARK.dab,
      row: draw() < 0.65 ? R.poppy : R.gold,
      tone: 0.02,
      face: 0,
      lift: 0.008,
      seed: draw(),
    });
    const lineDir = new Vector3(1, roll * 0.5, 0)
      .transformDirection(lean)
      .normalize()
      .toArray();
    for (let l = 0; l < 3; l++) {
      const linePos = new Vector3(nx, ny + (0.14 - l * 0.14) * nh, 0.046)
        .applyMatrix4(lean)
        .toArray();
      paint.bags.solids.add({
        p: linePos,
        n: boardN,
        dir: lineDir,
        w: nw * lerp(0.32, 0.44, draw()),
        h: 0.01,
        mark: MARK.streak,
        row: R.dark,
        tone: 0.05,
        face: 0,
        lift: 0.006,
        seed: draw(),
      });
    }
  }
  // Fallen paper scraps scattered on the ground in neglect/ruin.
  const fallen = age >= 3 ? 4 + (age - 2) * 3 : 0;
  for (let i = 0; i < fallen; i++) {
    const px = wobble(draw, w * 1.15);
    const pz = lerp(0.22, 0.9, draw());
    paint.bags.solids.add({
      p: [px, 0.03, pz],
      n: normalized([wobble(draw, 0.2), 1, wobble(draw, 0.2)]),
      dir: [Math.cos(draw() * TAU), 0, Math.sin(draw() * TAU)],
      w: lerp(0.09, 0.16, draw()),
      h: lerp(0.08, 0.13, draw()),
      mark: MARK.flat,
      row: R.bone,
      tone: -0.06 + wobble(draw, 0.08),
      face: 0,
      lift: 0.01,
      seed: draw(),
    });
  }
}

/** Stand-alone timber village postbox beside the noticeboard. */
function buildPostbox(
  paint: Paint,
  draw: Draw,
  atX: number,
  age: Age,
  decay: number,
): Post {
  const postTilt = new Matrix4()
    .makeTranslation(atX, 0, 0.12)
    .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.22)))
    .multiply(new Matrix4().makeRotationY(-0.22));
  paint.built.bar(
    [0, -0.35, 0],
    [0, 1.02, 0],
    [0.1, 0.1],
    R.timber,
    -0.06,
    postTilt,
  );
  const bodyRow = age >= 4 ? R.earth : R.coral;
  paint.built.box(
    [0, 1.18, 0],
    [0.34, 0.46, 0.28],
    bodyRow,
    -0.02 - decay * 0.08,
    {
      pose: postTilt,
    },
  );
  // Dark letter slot & brass plate.
  paint.built.box([0, 1.31, 0.145], [0.22, 0.042, 0.02], R.dark, -0.08, {
    pose: postTilt,
  });
  paint.built.box([0, 1.15, 0.144], [0.18, 0.12, 0.014], R.cream, 0.04, {
    pose: postTilt,
  });
  // Pitched little timber cap roof on the postbox.
  for (const side of [-1, 1]) {
    const capPose = postTilt
      .clone()
      .multiply(new Matrix4().makeTranslation(side * 0.11, 1.47, 0))
      .multiply(new Matrix4().makeRotationZ(-side * 0.48));
    paint.wood.add(boxOf(0.26, 0.036, 0.36), R.timber, -0.02, capPose);
  }
  return { at: [atX, 0, 0.12], radius: 0.22, height: 1.52 };
}

/** Builds a shingled village noticeboard with pinned notes and side postbox. */
export function noticeboard(asked: NoticeboardAsked, parts: Parts): Form {
  const { weight, age, rand } = asked;
  const seed = Math.floor(rand.fork("noticeboard").next() * 1e6);
  const draw = drawsFrom(seed * 89 + 11);
  const paint = new Paint(parts);
  const decay = DECAY[age];
  const scale = WEIGHT_SCALE[weight];
  const w = 1.42 * scale;
  const h = 0.92 * scale;
  const boardY = 1.38 * lerp(0.92, 1.06, weight / 4);
  const lean = new Matrix4().makeRotationZ(decay * wobble(draw, 0.14));
  const postboxX = w * 0.5 + 0.52;
  layCobblePad(paint, draw, w * 0.68 + 0.45, decay);
  buildBoardFrame(paint, draw, w, h, boardY, decay, lean);
  buildRoofHood(paint, draw, w, boardY + h * 0.5 + 0.12, age, decay, lean);
  buildNotes(paint, draw, w, h, boardY, weight, age, decay, lean);
  const boxSolid = buildPostbox(paint, draw, postboxX, age, decay);
  dressFoot(paint, draw, w * 0.72 + 0.38, age, 6 + weight * 2, R.daisy);
  const solids: (Post | Block)[] = [
    { at: [0, 1.1, 0], half: [w * 0.54, 1.1, 0.22], turn: 0 },
    boxSolid,
  ];
  return finishFixture(paint, weight, solids, { sink: 0.05, drape: 0.45 });
}
