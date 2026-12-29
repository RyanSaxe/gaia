// Wooden Dock and Rowboat: weathered oak pier extending over water with
// coiled-rope bollards, wooden cleat & coiled mooring line, a clinker-built
// painted wooden rowboat moored alongside (curved ribs, thwarts, wooden oars),
// and a warm dockside lantern-post that extinguishes cleanly at age 4.

import { TAU, type Vec3, drawsFrom, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, turnedOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { type MovingPart, Paint, type Parts } from "../paint/paint.ts";
import type { Solids } from "../paint/solids.ts";
import { mountPart } from "../parts/budget.ts";
import { pier } from "../parts/pier.ts";
import { Surface, gridOf } from "../surface.ts";
import { Matrix4, Vector3 } from "../three.ts";
import { tubeOf } from "../tube.ts";
import {
  DECAY_BY_AGE,
  type HullProfile,
  WATER_SINK,
  addCatenaryRope,
  addDeckRopeCoil,
  addHangingLantern,
  addWaterlineRipples,
  buildHullShell,
  byWeight,
  finishWaterfront,
  hullPoint,
  hullStation,
  waterfrontMossCap,
  waterfrontWaterlineBand,
} from "./shared.ts";

export interface DockAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly seed: number;
  /** Painted hull color family for the moored rowboat. */
  readonly boatColor?: "sky" | "coral" | "cream";
}

const BOAT_RAMPS = {
  sky: { topside: R.sky, stripe: R.white, boot: R.clay },
  coral: { topside: R.coral, stripe: R.cream, boot: R.dark },
  cream: { topside: R.cream, stripe: R.poppy, boot: R.clay },
} as const;

interface RowboatSpec {
  readonly boat: MovingPart;
  readonly draw: Draw;
  readonly age: Age;
  readonly decay: number;
  readonly profile: HullProfile;
  readonly pose: Matrix4;
  readonly boatColor: "sky" | "coral" | "cream";
}

/** Appends loose triangles and optional cloth flex weights from `from` into `into`. */
function appendSolids(into: Solids, from: Solids): void {
  const before = into.rows.length;
  for (const v of from.positions) into.positions.push(v);
  for (const v of from.normals) into.normals.push(v);
  for (const v of from.rows) into.rows.push(v);
  for (const v of from.tone) into.tone.push(v);
  if (from.flex !== undefined) {
    into.flex ??= Array.from({ length: before }, () => 0);
    for (const f of from.flex) into.flex.push(f);
  } else if (into.flex !== undefined) {
    for (let i = 0; i < from.rows.length; i++) into.flex.push(0);
  }
}

/** Bent-oak interior ribs curving smoothly from gunwale to keel to gunwale. */
function buildRowboatRibs(spec: RowboatSpec): void {
  const { boat, profile, pose } = spec;
  const stations = [0.16, 0.28, 0.4, 0.52, 0.64, 0.76, 0.86];
  for (const u of stations) {
    const line: Vec3[] = [];
    for (let i = 0; i <= 10; i++) {
      const f = i / 10;
      const side: -1 | 1 = f < 0.5 ? -1 : 1;
      const v = Math.abs(f * 2 - 1);
      line.push(hullPoint(profile, side, u, lerp(0.06, 0.96, v), 0.065));
    }
    boat.wood.add(
      tubeOf(line, () => 0.022, { sides: 5, uneven: 0 }),
      R.timber,
      -0.04,
      pose,
    );
  }
}

/** Three wooden thwarts (seats), bilge floorboards, and iron oarlocks. */
function buildRowboatThwarts(spec: RowboatSpec): void {
  const { boat, draw, age, decay, profile, pose } = spec;
  const thwarts: readonly (readonly [number, number])[] = [
    [0.14, 0.34],
    [0.5, 0.3],
    [0.82, 0.28],
  ];
  for (const [idx, [u, depth]] of thwarts.entries()) {
    if (age >= 4 && idx === 1 && draw() < 0.35) continue;
    const st = hullStation(profile, u);
    const y = lerp(st.keel, st.sheer, 0.72);
    const span = Math.max(0.32, st.halfBeam * 1.84);
    const tilt = age >= 4 ? wobble(draw, 0.14) : 0;
    boat.built.box(
      [0, y, st.z],
      [span, 0.045, depth],
      R.timber,
      0.02 - decay * 0.08,
      { roll: tilt, pose },
    );
  }
  // Slatted wooden bilge duckboards.
  for (const xOff of [-0.14, 0, 0.14]) {
    boat.built.box(
      [xOff, profile.keelY + 0.12, 0],
      [0.1, 0.028, profile.length * 0.56],
      R.timber,
      -0.12,
      { pose },
    );
  }
  // Iron oarlocks mounted on port & starboard midship gunwales.
  for (const side of [-1, 1] as const) {
    const gun = hullPoint(profile, side, 0.48, 1, 0.01);
    boat.wood.add(
      cylinderOf(0.022, 0.022, 0.09, 6).shifted(gun[0], gun[1] + 0.04, gun[2]),
      R.dark,
      0.1,
      pose,
    );
    boat.wood.bar(
      [gun[0], gun[1] + 0.08, gun[2] - 0.035],
      [gun[0], gun[1] + 0.08, gun[2] + 0.035],
      [0.024, 0.024],
      R.dark,
      0.1,
      pose,
    );
  }
}

/** Hand-shaped wooden oars (tapered loom + flat paddle blade) resting inside the rowboat. */
function buildRowboatOars(spec: RowboatSpec): void {
  const { boat, draw, age, profile, pose } = spec;
  const oarCount = age >= 4 ? 1 : 2;
  const oarLen = profile.length * 0.72;
  for (let i = 0; i < oarCount; i++) {
    const side = i === 0 ? -1 : 1;
    const stMid = hullStation(profile, 0.5);
    const seatY = lerp(stMid.keel, stMid.sheer, 0.77) + 0.04;
    const x = side * profile.beam * 0.18 + wobble(draw, 0.03);
    const yaw = side * 0.09 + (age >= 4 ? 0.24 : 0);
    const oarPose = pose
      .clone()
      .multiply(new Matrix4().makeTranslation(x, seatY, -0.05))
      .multiply(new Matrix4().makeRotationY(yaw))
      .multiply(new Matrix4().makeRotationX(age >= 4 ? 0.12 : 0.02));
    // Shaft / loom.
    boat.wood.add(
      cylinderOf(0.022, 0.026, oarLen * 0.74, 8)
        .turnedX(Math.PI / 2)
        .shifted(0, 0, oarLen * 0.12),
      R.timber,
      0.06,
      oarPose,
    );
    // Flat tapered oar blade toward stern.
    boat.built.box(
      [0, 0, -oarLen * 0.34],
      [0.14, 0.022, oarLen * 0.34],
      R.timber,
      0.04,
      { pose: oarPose },
    );
    // Painted blade tip stripe.
    boat.wood.add(
      boxOf(0.144, 0.025, 0.12).shifted(0, 0, -oarLen * 0.45),
      age >= 4 ? R.earth : R.poppy,
      0,
      oarPose,
    );
  }
}

/** Waterlogged dark bilge water inside the listing rowboat at age 4 (no static hull marks that would detach). */
function buildRowboatDecay(spec: RowboatSpec): void {
  const { boat, age, profile, pose } = spec;
  if (age < 4) return;
  // Dark stagnant water filling the half-sunk bilge (1 - v so normals face upward +Y).
  const bilge = gridOf(
    (u, v) => {
      const st = hullStation(profile, lerp(0.1, 0.88, 1 - v));
      const x = lerp(-st.halfBeam * 0.72, st.halfBeam * 0.72, u);
      return [x, profile.keelY + profile.depth * 0.62, st.z];
    },
    4,
    6,
  ).under(pose);
  boat.washes.push({
    mesh: bilge,
    row: R.water,
    second: {
      row: R.moss,
      mix: Array.from({ length: bilge.count }, () => 0.58),
    },
    shift: -0.24,
    patch: 0.6,
    rough: 0.1,
  });
}

/** Builds the complete clinker-built rowboat inside a `bob` motion bucket and returns its bow mooring ring position. */
function buildRowboat(
  paint: Paint,
  parts: Parts,
  draw: Draw,
  age: Age,
  decay: number,
  at: Vec3,
  yaw: number,
  length: number,
  beam: number,
  boatColor: "sky" | "coral" | "cream",
): Vec3 {
  const profile: HullProfile = {
    length,
    beam,
    depth: 0.62,
    keelY: -0.22,
    transom: 0.44,
    bowRise: 0.24,
    sternRise: 0.14,
    clinker: true,
  };
  // At age 4, the rowboat sits waterlogged and half-sunk with a dramatic list while keeping its hull legible.
  const sinkDrop = age >= 4 ? -0.14 : -decay * 0.06;
  const listRoll = age >= 4 ? 0.34 : decay * 0.1;
  const listPitch = age >= 4 ? 0.12 : decay * 0.04;
  const pose = new Matrix4()
    .makeTranslation(at[0], at[1] + sinkDrop, at[2])
    .multiply(new Matrix4().makeRotationY(yaw))
    .multiply(new Matrix4().makeRotationZ(listRoll))
    .multiply(new Matrix4().makeRotationX(listPitch));

  const boat = paint.moving({
    kind: "bob",
    pivot: [at[0], 0.04, at[2]],
    amp: 0.04,
    roll: 0.038,
    speed: 1.55,
    phase: draw() * TAU,
  });

  const baseColors = BOAT_RAMPS[boatColor];
  const shellPaint = new Paint(parts);
  buildHullShell(shellPaint, profile, pose, {
    topside: age >= 4 ? R.slate : baseColors.topside,
    stripe: age >= 4 ? R.bone : baseColors.stripe,
    boot: age >= 4 ? R.earth : baseColors.boot,
    interior: R.timber,
    trim: R.timber,
    decay,
  });
  appendSolids(boat.wood, shellPaint.wood);
  const spec: RowboatSpec = {
    boat,
    draw,
    age,
    decay,
    profile,
    pose,
    boatColor,
  };
  buildRowboatRibs(spec);
  buildRowboatThwarts(spec);
  buildRowboatOars(spec);
  buildRowboatDecay(spec);
  // Bow iron painter ring for mooring line attachment.
  const bowPt = hullPoint(profile, 1, 0.96, 0.95);
  return new Vector3(0, bowPt[1] + 0.04, bowPt[2]).applyMatrix4(pose).toArray();
}

/** Wooden deck cleat, coiled mooring line, and optional fisherman's crate seated on guaranteed-intact timber pads. */
function buildDockFittings(
  paint: Paint,
  draw: Draw,
  weight: Weight,
  age: Age,
  pierW: number,
  pierL: number,
  deckY: number,
  bowRing: Vec3,
): void {
  // Align cleat directly over the continuous starboard stringer (0.387 * pierW) and bridge intact planks to center stringer.
  const cleatX = pierW * 0.385;
  const cleatZ = pierL * 0.18;
  const ropeRow = age >= 3 ? R.earth : R.straw;
  const padTone = -0.04 - (age >= 4 ? 0.08 : 0);
  if (age >= 3) {
    // Guaranteed-intact oak backing planks spanning center-to-starboard stringers so cleat & rope coil never float over missing age-4 planks.
    paint.built.box(
      [pierW * 0.2, deckY - 0.004, cleatZ + 0.08],
      [pierW * 0.54, 0.052, 0.72],
      R.timber,
      padTone,
    );
  }
  // Bolted oak mooring cleat with twin horn tips and iron bolt heads.
  paint.built.box(
    [cleatX, deckY + 0.07, cleatZ],
    [0.12, 0.09, 0.28],
    R.timber,
    -0.05,
  );
  paint.built.box(
    [cleatX, deckY + 0.13, cleatZ],
    [0.11, 0.06, 0.54],
    R.timber,
    0.03,
  );
  for (const bz of [-0.09, 0.09]) {
    paint.wood.add(
      cylinderOf(0.022, 0.022, 0.03, 6).shifted(
        cleatX,
        deckY + 0.165,
        cleatZ + bz,
      ),
      R.dark,
      0.1,
    );
  }
  // Coiled hemp line resting neatly beside the cleat.
  addDeckRopeCoil(
    paint,
    draw,
    [cleatX - 0.34, deckY + 0.03, cleatZ + 0.16],
    0.24,
    ropeRow,
  );
  // Drooping catenary mooring line from cleat to rowboat bow ring.
  const sag = age >= 4 ? 0.42 : 0.22;
  addCatenaryRope(
    paint,
    [cleatX + 0.04, deckY + 0.1, cleatZ],
    bowRing,
    sag,
    0.024,
    ropeRow,
    -0.02,
    88,
  );
  // Shoreward fisherman's slatted crate + bait bucket on medium/large docks.
  if (weight < 2) return;
  const crateX = -pierW * 0.22;
  const crateZ = -pierL * 0.28;
  if (age >= 3) {
    // Intact deck platform spanning port-to-center stringers beneath the crate & bait bucket.
    paint.built.box(
      [-pierW * 0.16, deckY - 0.004, crateZ + 0.04],
      [pierW * 0.68, 0.052, 0.68],
      R.timber,
      padTone,
    );
  }
  const tilt = age >= 4 ? 0.22 : wobble(draw, 0.04);
  paint.built.box(
    [crateX, deckY + 0.24, crateZ],
    [0.56, 0.42, 0.42],
    R.timber,
    0.02,
    {
      roll: tilt,
    },
  );
  paint.wood.add(
    cylinderOf(0.15, 0.12, 0.3, 10).shifted(
      crateX + 0.44,
      deckY + 0.17,
      crateZ + 0.12,
    ),
    age >= 4 ? R.earth : R.timber,
    -0.06,
  );
}

/** Dockside timber gallows lantern post mounted coaxially atop its king piling with a shared lean frame. */
function buildDockLantern(
  paint: Paint,
  draw: Draw,
  weight: Weight,
  age: Age,
  decay: number,
  x: number,
  z: number,
  deckY: number,
  solids: (Post | Block)[],
  lamps: Lamp[],
): void {
  const pilingTop = deckY + 0.56;
  const postRise = byWeight([2.05, 2.25, 2.45, 2.65, 2.85], weight);
  const sharedPose = new Matrix4()
    .makeTranslation(x, 0, z)
    .multiply(new Matrix4().makeRotationZ(decay * wobble(draw, 0.06)))
    .multiply(new Matrix4().makeRotationX(decay * wobble(draw, 0.05)));
  // Heavy weathered oak king piling sunk to `-WATER_SINK` in the shared lean frame.
  const tall = pilingTop + WATER_SINK;
  const body = cylinderOf(0.165, 0.195, tall, 10, 4);
  const tones = new Float32Array(body.count);
  for (let i = 0; i < body.count; i++) {
    const [, py] = body.place(i);
    const wy = py + (pilingTop - WATER_SINK) * 0.5;
    tones[i] =
      wy < 0.25 ? -0.24 : lerp(-0.1, 0.08, Math.min(1, wy / pilingTop));
  }
  paint.wood.add(
    new Surface(body.positions, body.normals, body.index, tones).shifted(
      0,
      (pilingTop - WATER_SINK) * 0.5,
      0,
    ),
    R.timber,
    -0.04,
    sharedPose,
  );
  paint.part("waterfront/waterline", 4, waterfrontWaterlineBand, {
    bag: "leaves",
    p: [x, 0.04, z],
    turn: draw() * TAU,
    size: 0.39,
    mark: 0.29,
    full: lerp(0.55, 1, decay),
    row: R.moss,
    tone: -0.1,
  });
  // Iron socket collar binding the turned oak lantern post cleanly onto the king piling crown.
  paint.wood.add(
    cylinderOf(0.185, 0.195, 0.14, 12).shifted(0, pilingTop - 0.02, 0),
    R.dark,
    0.08,
    sharedPose,
  );
  const topY = pilingTop + postRise;
  const shaft = turnedOf(
    [
      [0.145, pilingTop - 0.05],
      [0.105, pilingTop + 0.14],
      [0.085, pilingTop + postRise * 0.55],
      [0.105, pilingTop + postRise * 0.6],
      [0.074, topY - 0.08],
      [0.102, topY],
      [0.018, topY + 0.2],
    ],
    8,
  );
  paint.wood.add(shaft, R.timber, -0.04, sharedPose);
  // Timber gallows crossarm pointing over the dock (+x) with diagonal knee brace & iron hanger rod.
  const out = 0.68;
  paint.built.bar(
    [-0.14, topY - 0.06, 0],
    [out + 0.06, topY - 0.06, 0],
    [0.09, 0.09],
    R.timber,
    -0.02,
    sharedPose,
  );
  paint.built.bar(
    [0.04, topY - 0.56, 0],
    [out * 0.62, topY - 0.08, 0],
    [0.07, 0.07],
    R.timber,
    -0.04,
    sharedPose,
  );
  paint.wood.bar(
    [out, topY - 0.08, 0],
    [out, topY - 0.24, 0],
    [0.024, 0.024],
    R.dark,
    0.08,
    sharedPose,
  );
  addHangingLantern(paint, draw, lamps, {
    localAt: [out, topY - 0.44, 0],
    pose: sharedPose,
    age,
    reach: byWeight([5.6, 6.4, 7.2, 8.0, 9.0], weight),
    scale: 1.06,
  });
  solids.push({ at: [x, 0, z], radius: 0.22, height: topY });
  if (age < 2) return;
  for (let i = 0; i < (age >= 4 ? 3 : 1); i++) {
    const my = lerp(pilingTop + 0.25, topY - 0.4, (i + 0.5) / 3);
    const mp = new Vector3(0, my, 0).applyMatrix4(sharedPose).toArray();
    paint.part("waterfront/moss-cap", i % 6, waterfrontMossCap, {
      bag: "leaves",
      p: mp,
      turn: draw() * TAU,
      size: lerp(0.2, 0.34, decay),
      full: lerp(0.5, 1, decay),
      row: i % 2 === 0 ? R.ivy : R.moss,
      tone: -0.1,
    });
  }
}

/** Builds a weathered wooden dock with moored clinker rowboat and warm dockside lantern post. */
export function dock(asked: DockAsked, parts: Parts): Form {
  const { weight, age, seed, boatColor = "sky" } = asked;
  const draw = drawsFrom(seed * 241 + 73);
  const paint = new Paint(parts);
  const decay = DECAY_BY_AGE[age];

  const pierL = byWeight([3.8, 4.5, 5.2, 6.0, 6.8], weight);
  const pierW = byWeight([1.85, 2.05, 2.25, 2.5, 2.75], weight);
  const deckY = 0.72;
  const solids: (Post | Block)[] = [];
  const lamps: Lamp[] = [];

  // Shared weathered oak pier extending over water (`sink: 1.2`).
  const pierForm = pier(
    {
      age,
      seed: seed + 5,
      length: pierL,
      width: pierW,
      deckHeight: deckY,
      hasBollards: true,
      hasCurb: weight >= 2,
    },
    parts,
  );
  mountPart({ paint, parts, solids, lamps }, pierForm, [0, 0, 0], 0);

  // Clinker-built painted wooden rowboat moored alongside the starboard (+x) edge.
  const boatL = byWeight([2.85, 3.15, 3.45, 3.75, 4.05], weight);
  const boatB = byWeight([1.15, 1.24, 1.32, 1.4, 1.48], weight);
  const boatX = pierW * 0.5 + boatB * 0.64 + 0.22;
  const boatZ = pierL * 0.06;
  const boatYaw = age >= 4 ? 0.24 : -0.12 + wobble(draw, 0.08);
  const bowRing = buildRowboat(
    paint,
    parts,
    draw,
    age,
    decay,
    [boatX, 0, boatZ],
    boatYaw,
    boatL,
    boatB,
    boatColor,
  );
  solids.push({
    at: [boatX, 0.25, boatZ],
    half: [boatB * 0.55, 0.4, boatL * 0.52],
    turn: boatYaw,
  });

  // Deck cleat, coiled mooring line, catenary painter, and dockside crate.
  buildDockFittings(paint, draw, weight, age, pierW, pierL, deckY, bowRing);

  // Coaxial heavy king piling + turned oak gallows lantern post sharing one lean transform.
  buildDockLantern(
    paint,
    draw,
    weight,
    age,
    decay,
    -(pierW * 0.48 + 0.14),
    pierL * 0.24,
    deckY,
    solids,
    lamps,
  );

  addWaterlineRipples(
    paint,
    draw,
    [boatX, boatZ],
    boatB * 0.62,
    boatL * 0.56,
    22 + weight * 4,
    decay,
  );
  return finishWaterfront(paint, weight, solids, lamps, pierL * 0.5 + 1.6);
}
