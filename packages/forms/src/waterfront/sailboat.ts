// Moored Sailboat: graceful painted wooden sloop hull moored at a timber stake
// and bobbing buoy (`sink: 1.2`), tapered wooden mast with yard/boom, furled
// cream canvas sail lashed with dark ties, rigging stays, cockpit coaming, and
// a warm stern riding lantern. Lists low with tattered rags & cracked mast at age 4.

import { TAU, type Vec3, clamp, drawsFrom, lerp, noise } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, torusOf, turnedOf } from "../bodies.ts";
import type { Age, Block, Form, Lamp, Post, Weight } from "../form.ts";
import { R } from "../paint/light.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { Surface, gridOf } from "../surface.ts";
import { Matrix4, Vector3 } from "../three.ts";
import { tubeOf } from "../tube.ts";
import {
  DECAY_BY_AGE,
  type HullProfile,
  addCatenaryRope,
  addHangingLantern,
  addWaterlineRipples,
  addWeatheredPiling,
  buildHullShell,
  byWeight,
  canvasWeave,
  finishWaterfront,
  hullPoint,
  hullStation,
  waterfrontMossCap,
  waterfrontWaterlineBand,
} from "./shared.ts";

export interface SailboatAsked {
  readonly weight: Weight;
  readonly age: Age;
  readonly seed: number;
  /** Painted hull accent color family. */
  readonly hullColor?: "cream" | "sky" | "coral";
}

const SLOOP_PALETTES = {
  cream: { topside: R.cream, stripe: R.poppy, boot: R.clay },
  sky: { topside: R.sky, stripe: R.cream, boot: R.dark },
  coral: { topside: R.coral, stripe: R.white, boot: R.clay },
} as const;

interface SloopSpec {
  readonly paint: Paint;
  readonly draw: Draw;
  readonly weight: Weight;
  readonly age: Age;
  readonly decay: number;
  readonly profile: HullProfile;
  readonly pose: Matrix4;
  readonly mastZ: number;
  readonly deckY: number;
  readonly mastH: number;
  readonly boomLen: number;
  readonly lamps: Lamp[];
}

/** Natural timber foredeck, side decks, raised cabin trunk with portholes, and curved cockpit coaming. */
function buildDeckAndCockpit(spec: SloopSpec): void {
  const { paint, age, decay, weight, profile, pose } = spec;
  const { length, beam } = profile;
  // Foredeck covering u in [0.58, 0.99] (normals pointing +Y).
  const foredeck = gridOf(
    (u, v) => {
      const station = lerp(0.56, 0.98, 1 - v);
      const st = hullStation(profile, station);
      const x = lerp(-st.halfBeam * 0.96, st.halfBeam * 0.96, u);
      const camber = 0.06 * (1 - (u * 2 - 1) ** 2);
      return [x, st.sheer - 0.02 + camber, st.z];
    },
    6,
    6,
  );
  paint.wood.add(foredeck, R.timber, 0.06 - decay * 0.1, pose);
  // Side deck walkways flanking the cockpit well (u in [0.02, 0.58]).
  for (const side of [-1, 1] as const) {
    const walkway = gridOf(
      (u, v) => {
        const station = lerp(0.03, 0.58, 1 - v);
        const st = hullStation(profile, station);
        const innerX = side * st.halfBeam * 0.62;
        const outerX = side * st.halfBeam * 0.96;
        const x = side > 0 ? lerp(innerX, outerX, u) : lerp(outerX, innerX, u);
        return [x, st.sheer - 0.03, st.z];
      },
      2,
      6,
    );
    paint.wood.add(walkway, R.timber, 0.04 - decay * 0.1, pose);
    // Raised varnished cockpit coaming wall along each side.
    const coamLine: Vec3[] = [];
    for (let i = 0; i <= 8; i++) {
      const st = hullStation(profile, lerp(0.1, 0.56, i / 8));
      coamLine.push([side * st.halfBeam * 0.62, st.sheer + 0.09, st.z]);
    }
    paint.wood.add(
      tubeOf(coamLine, () => 0.045, { sides: 6, uneven: 0 }),
      R.timber,
      -0.08,
      pose,
    );
    // Cockpit slatted bench inside the well.
    const benchSt = hullStation(profile, 0.3);
    paint.built.box(
      [side * benchSt.halfBeam * 0.44, benchSt.sheer - 0.24, benchSt.z],
      [0.24, 0.04, length * 0.36],
      R.timber,
      0.02,
      { pose },
    );
  }
  // Curved wooden tiller at stern.
  const sternSt = hullStation(profile, 0.08);
  paint.wood.bar(
    [0, sternSt.sheer + 0.02, sternSt.z - 0.06],
    [0, sternSt.sheer + 0.14, sternSt.z + 0.85],
    [0.048, 0.048],
    R.timber,
    0.04,
    pose,
  );
  // Cozy painted cabin trunk / coachroof on weight >= 1 with brass portholes.
  if (weight < 1) return;
  const cabSt = hullStation(profile, 0.64);
  const cabW = beam * 0.56;
  const cabL = length * 0.26;
  const cabH = 0.34;
  paint.built.box(
    [0, cabSt.sheer + cabH * 0.42, cabSt.z],
    [cabW, cabH, cabL],
    age >= 4 ? R.bone : R.white,
    0.02 - decay * 0.12,
    { pose },
  );
  paint.wood.add(
    boxOf(cabW + 0.08, 0.06, cabL + 0.08).shifted(
      0,
      cabSt.sheer + cabH * 0.94,
      cabSt.z,
    ),
    R.timber,
    -0.02,
    pose,
  );
  for (const side of [-1, 1] as const) {
    const portX = side * (cabW * 0.5 + 0.015);
    const portY = cabSt.sheer + cabH * 0.46;
    const brass = torusOf(0.082, 0.016, 6, 12)
      .turnedY(Math.PI / 2)
      .shifted(portX, portY, cabSt.z);
    paint.wood.add(brass, R.gold, -0.06 - decay * 0.15, pose);
    const pane = cylinderOf(0.072, 0.072, 0.02, 10)
      .turnedZ(Math.PI / 2)
      .shifted(portX, portY, cabSt.z);
    paint.wood.add(
      pane,
      age >= 4 ? R.slate : R.glass,
      age >= 4 ? -0.14 : 0.06,
      pose,
    );
  }
}

/** Tapered wooden mast (cracked and collapsed downward at age 4), boom, optional gaff yard, and wooden mast hoops. */
function buildMastAndSpars(spec: SloopSpec): {
  readonly mastTop: Vec3;
  readonly breakPt: Vec3;
  readonly snappedMastEnd: Vec3;
  readonly boomTip: Vec3;
  readonly boomStart: Vec3;
} {
  const {
    paint,
    draw,
    weight,
    age,
    profile,
    mastZ,
    deckY,
    mastH,
    boomLen,
    pose,
  } = spec;
  const isCracked = age >= 4;
  const breakH = mastH * 0.36;
  const lowerH = isCracked ? breakH : mastH;
  paint.wood.add(
    cylinderOf(0.056, 0.095, lowerH + 0.45, 10).shifted(
      0,
      deckY + lowerH * 0.5 - 0.22,
      mastZ,
    ),
    R.timber,
    0.04,
    pose,
  );
  const breakPt: Vec3 = [0, deckY + breakH, mastZ];
  let mastTop: Vec3 = [0, deckY + mastH, mastZ];
  // Collapsed upper mast angles DOWNWARD under gravity onto the starboard aft gunwale rail.
  const restGunwale = hullPoint(profile, 1, 0.24, 1);
  const snappedMastEnd: Vec3 = [
    restGunwale[0] + 0.18,
    restGunwale[1] + 0.08,
    restGunwale[2],
  ];
  if (isCracked) {
    paint.wood.bar(
      breakPt,
      snappedMastEnd,
      [0.066, 0.066],
      R.timber,
      -0.04,
      pose,
    );
    // Splintered wood shards at the break crown.
    paint.wood.bar(
      [0.03, breakPt[1] - 0.06, mastZ],
      [0.08, breakPt[1] + 0.18, mastZ - 0.05],
      [0.03, 0.025],
      R.timber,
      0.08,
      pose,
    );
    mastTop = breakPt;
  } else {
    // Masthead truck ball finial & streaming swallowtail pennant (pinned at hoist, billowing to tail).
    paint.wood.add(
      cylinderOf(0.07, 0.07, 0.05, 10).shifted(0, deckY + mastH + 0.03, mastZ),
      R.gold,
      0.06,
      pose,
    );
    const hoistY = deckY + mastH + 0.09;
    const segs = 4;
    const pFront = gridOf(
      (u, v) => [
        0,
        hoistY + (v - 0.5) * 0.1 * (1 - 0.85 * u),
        mastZ - 0.48 * u,
      ],
      segs,
      1,
    ).withFlex((_, i) => {
      const col = i % (segs + 1);
      return col === 0 ? 0 : (col / segs) ** 1.2;
    });
    const pBack = new Surface(
      pFront.positions,
      pFront.normals.map((v) => -v),
      pFront.index.map((v, i, a) => {
        if (i % 3 === 0) return a[i + 1] as number;
        return i % 3 === 1 ? (a[i - 1] as number) : v;
      }),
      pFront.tone,
      pFront.flex,
    );
    paint.wood.add(pFront, R.poppy, 0.05, pose);
    paint.wood.add(pBack, R.poppy, 0.05, pose);
  }
  // Wooden mast hoops stacked above the boom gooseneck.
  const boomY = deckY + 0.62;
  for (let i = 0; i < (isCracked ? 3 : 5); i++) {
    const hoop = torusOf(0.115, 0.016, 6, 12)
      .turnedX(Math.PI / 2 + wobble(draw, 0.05))
      .shifted(0, boomY + 0.14 + i * 0.11, mastZ);
    paint.wood.add(hoop, R.timber, -0.06, pose);
  }
  // Boom extending aft from mast gooseneck; when cracked, rests cleanly on the starboard quarter gunwale above the cabin.
  const quarterGunwale = hullPoint(profile, 1, 0.12, 1);
  const boomStart: Vec3 = [0, boomY, mastZ - 0.08];
  const boomTip: Vec3 = isCracked
    ? [quarterGunwale[0] + 0.12, quarterGunwale[1] + 0.06, quarterGunwale[2]]
    : [0, boomY + 0.08, mastZ - boomLen];
  paint.wood.bar(boomStart, boomTip, [0.068, 0.068], R.timber, 0.02, pose);
  // Stern boom crutch (X-timber rest on the transom).
  if (!isCracked) {
    const crutchZ = mastZ - boomLen + 0.25;
    paint.built.bar(
      [-0.22, deckY - 0.06, crutchZ],
      [0.14, boomY + 0.16, crutchZ],
      [0.048, 0.048],
      R.timber,
      -0.06,
      pose,
    );
    paint.built.bar(
      [0.22, deckY - 0.06, crutchZ],
      [-0.14, boomY + 0.16, crutchZ],
      [0.048, 0.048],
      R.timber,
      -0.06,
      pose,
    );
  }
  // Optional angled gaff yard on larger sloops (weight >= 2).
  if (weight >= 2 && !isCracked) {
    paint.wood.bar(
      [0, boomY + 0.32, mastZ - 0.1],
      [0, boomY + 0.68, mastZ - boomLen * 0.72],
      [0.052, 0.052],
      R.timber,
      0.04,
      pose,
    );
  }
  return { mastTop, breakPt, snappedMastEnd, boomStart, boomTip };
}

/** Builds double-sided storm-tattered canvas rag strips draped over the exterior starboard boom & collapsed spar at age 4. */
function buildTatteredRags(
  spec: SloopSpec,
  boomStart: Vec3,
  boomTip: Vec3,
  breakPt: Vec3,
  snappedMastEnd: Vec3,
): void {
  const { paint, draw, pose, profile } = spec;
  // Exterior tattered sail strips draped cleanly outboard over the starboard rail from the collapsed upper mast.
  for (let i = 0; i < 3; i++) {
    const t0 = 0.26 + i * 0.22;
    const t1 = t0 + 0.18;
    const a: Vec3 = [
      lerp(breakPt[0], snappedMastEnd[0], t0),
      lerp(breakPt[1], snappedMastEnd[1], t0),
      lerp(breakPt[2], snappedMastEnd[2], t0),
    ];
    const b: Vec3 = [
      lerp(breakPt[0], snappedMastEnd[0], t1),
      lerp(breakPt[1], snappedMastEnd[1], t1),
      lerp(breakPt[2], snappedMastEnd[2], t1),
    ];
    // Push lower cloth hem outboard (+X past starboard hull sheer) so cloth never clips through cockpit/cabin.
    const outX =
      Math.max(a[0], b[0], profile.beam * 0.54) + lerp(0.18, 0.36, draw());
    const drop = lerp(0.45, 0.72, draw());
    const tipA: Vec3 = [outX, a[1] - drop, a[2] - 0.06];
    const tipB: Vec3 = [outX - 0.06, b[1] - drop * 0.75, b[2] + 0.04];
    paint.wood.add(
      Surface.of(
        [a, b, tipB, tipA],
        [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2],
        undefined,
        [0, 0, 0.85, 0.85],
      ),
      R.bone,
      -0.05 + wobble(draw, 0.07),
      pose,
    );
  }
  // Two torn cloth pennants trailing outboard from the aft end of the resting boom.
  for (let i = 0; i < 2; i++) {
    const u0 = 0.58 + i * 0.2;
    const u1 = u0 + 0.15;
    const p0: Vec3 = [
      lerp(boomStart[0], boomTip[0], u0),
      lerp(boomStart[1], boomTip[1], u0),
      lerp(boomStart[2], boomTip[2], u0),
    ];
    const p1: Vec3 = [
      lerp(boomStart[0], boomTip[0], u1),
      lerp(boomStart[1], boomTip[1], u1),
      lerp(boomStart[2], boomTip[2], u1),
    ];
    const railX = Math.max(p0[0], p1[0], profile.beam * 0.52) + 0.24;
    const tail: Vec3 = [
      railX,
      Math.min(p0[1], p1[1]) - lerp(0.36, 0.56, draw()),
      p1[2] - 0.1,
    ];
    paint.wood.add(
      Surface.of([p0, p1, tail], [0, 1, 2, 0, 2, 1], undefined, [0, 0, 0.9]),
      R.bone,
      -0.06 + wobble(draw, 0.06),
      pose,
    );
  }
}

/** Furled cream canvas sail lashed along the boom (or tattered hanging rags at age 4). */
function buildFurledSail(
  spec: SloopSpec,
  boomStart: Vec3,
  boomTip: Vec3,
  breakPt: Vec3,
  snappedMastEnd: Vec3,
): void {
  const { paint, age, decay, pose } = spec;
  if (age >= 4) {
    buildTatteredRags(spec, boomStart, boomTip, breakPt, snappedMastEnd);
    return;
  }
  // Plump bundled furled cream canvas roll resting neatly atop the boom.
  const line: Vec3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const bump = 0.03 * Math.sin(t * Math.PI * 5);
    line.push([
      lerp(boomStart[0], boomTip[0], t),
      lerp(boomStart[1], boomTip[1], t) + 0.11 + bump,
      lerp(boomStart[2], boomTip[2], t),
    ]);
  }
  const spanZ = Math.max(0.1, boomStart[2] - boomTip[2]);
  const bundle = tubeOf(
    line,
    (t) => {
      const taper = Math.sin(Math.min(1, Math.max(0.05, t)) * Math.PI) ** 0.55;
      return (0.1 + 0.03 * noise(t * 9, 3)) * taper + 0.035;
    },
    { sides: 10, uneven: 0.1, seed: 55 },
  ).withFlex(([, py, pz]) => {
    const t = clamp((boomStart[2] - pz) / spanZ);
    const boomYAt = lerp(boomStart[1], boomTip[1], t);
    const top = clamp((py - (boomYAt + 0.1)) / 0.12);
    return 0.08 * top * Math.abs(Math.sin(t * Math.PI * 6));
  });
  const sailRow = age >= 3 ? R.bone : R.cream;
  paint.wood.add(bundle, sailRow, 0.05 - decay * 0.1, pose);
  // Dark rope sail-ties cinching the furled canvas to the boom at intervals.
  const ties = 5;
  for (let i = 1; i <= ties; i++) {
    const t = i / (ties + 1);
    const pt: Vec3 = [
      lerp(boomStart[0], boomTip[0], t),
      lerp(boomStart[1], boomTip[1], t) + 0.06,
      lerp(boomStart[2], boomTip[2], t),
    ];
    const tie = torusOf(0.145, 0.018, 6, 12).shifted(...pt);
    paint.wood.add(tie, R.dark, 0.04, pose);
  }
  // Subtle canvas weave brushstrokes aligned with the boom and matched to furled sail flex.
  const midWorld = new Vector3(
    (boomStart[0] + boomTip[0]) * 0.5,
    (boomStart[1] + boomTip[1]) * 0.5 + 0.19,
    (boomStart[2] + boomTip[2]) * 0.5,
  )
    .applyMatrix4(pose)
    .toArray();
  paint.part("waterfront/sail-weave", age % 4, canvasWeave, {
    bag: "solids",
    p: midWorld,
    turn: 0.14,
    size: 0.48,
    mark: 0.24,
    full: lerp(0.8, 0.45, decay),
    row: sailRow,
    tone: -0.02 - decay * 0.08,
  });
}

/** Crisp taut standing rigging stays (forestay, shrouds, backstay) and bowsprit. */
function buildRigging(spec: SloopSpec, mastTop: Vec3): Vec3 {
  const { paint, age, profile, pose } = spec;
  const bowTop = hullPoint(profile, 1, 0.99, 1);
  // Short projecting timber bowsprit.
  const spritEnd: Vec3 = [0, bowTop[1] + 0.14, bowTop[2] + 0.62];
  paint.wood.bar(
    [0, bowTop[1] - 0.02, bowTop[2] - 0.32],
    spritEnd,
    [0.058, 0.058],
    R.timber,
    0.02,
    pose,
  );
  const stayRow = R.dark;
  const stayThick: readonly [number, number] = [0.016, 0.016];
  // Forestay from masthead to bowsprit tip (slackened at age 4).
  if (age >= 4) {
    addCatenaryRope(
      paint,
      mastTop,
      spritEnd,
      0.55,
      0.014,
      stayRow,
      0,
      71,
      pose,
    );
  } else {
    paint.wood.bar(mastTop, spritEnd, stayThick, stayRow, 0.06, pose);
  }
  // Port & starboard shrouds to midship chainplates.
  for (const side of [-1, 1] as const) {
    const chain = hullPoint(profile, side, 0.56, 0.98);
    if (age >= 4 && side > 0) {
      addCatenaryRope(paint, mastTop, chain, 0.42, 0.014, stayRow, 0, 72, pose);
    } else {
      paint.wood.bar(mastTop, chain, stayThick, stayRow, 0.06, pose);
    }
  }
  // Backstay to stern transom.
  if (age < 4) {
    const sternTop = hullStation(profile, 0.02);
    paint.wood.bar(
      mastTop,
      [0, sternTop.sheer, sternTop.z],
      stayThick,
      stayRow,
      0.06,
      pose,
    );
  }
  return new Vector3(0, bowTop[1] + 0.02, bowTop[2] + 0.1)
    .applyMatrix4(pose)
    .toArray();
}

/** Weathered timber mooring piling (`sink: 1.2`) and bobbing painted mooring buoy ahead of the bow. */
function buildMooringStakeAndBuoy(
  paint: Paint,
  draw: Draw,
  age: Age,
  decay: number,
  stakeAt: Vec3,
  bowCleatWorld: Vec3,
  solids: (Post | Block)[],
): void {
  const ropeRow = age >= 3 ? R.earth : R.straw;
  const topY = 1.48 + wobble(draw, 0.08);
  addWeatheredPiling(paint, draw, {
    x: stakeAt[0],
    z: stakeAt[2],
    topY,
    radius: 0.145,
    decay,
    leanX: decay * 0.14,
    leanZ: -decay * 0.1,
    variant: 1,
    band: true,
  });
  solids.push({ at: [stakeAt[0], 0, stakeAt[2]], radius: 0.22, height: topY });
  // Coiled mooring wraps round the stake.
  for (let c = 0; c < (age >= 4 ? 2 : 4); c++) {
    const coil = torusOf(0.165, 0.026, 6, 14)
      .turnedX(Math.PI / 2 + wobble(draw, 0.06))
      .shifted(stakeAt[0], 0.92 + c * 0.055, stakeAt[2]);
    paint.wood.add(coil, ropeRow, -0.02);
  }
  // Bobbing painted wooden mooring buoy tethered between stake and bow.
  const buoyX = lerp(stakeAt[0], bowCleatWorld[0], 0.42) + 0.22;
  const buoyZ = lerp(stakeAt[2], bowCleatWorld[2], 0.42);
  const buoyTilt = new Matrix4()
    .makeTranslation(buoyX, 0.02, buoyZ)
    .multiply(new Matrix4().makeRotationZ(0.24 + decay * 0.25));
  const buoyBody = turnedOf(
    [
      [0.01, -0.18],
      [0.16, -0.06],
      [0.2, 0.08],
      [0.14, 0.22],
      [0.04, 0.3],
      [0.01, 0.34],
    ],
    12,
  );
  paint.wood.add(buoyBody, age >= 4 ? R.earth : R.poppy, 0.02, buoyTilt);
  paint.wood.add(
    cylinderOf(0.195, 0.202, 0.08, 12).shifted(0, 0.08, 0),
    age >= 4 ? R.bone : R.cream,
    0.04,
    buoyTilt,
  );
  // Catenary mooring painter rope from stake to bow cleat.
  addCatenaryRope(
    paint,
    [stakeAt[0], 0.98, stakeAt[2]],
    bowCleatWorld,
    age >= 4 ? 0.62 : 0.34,
    0.026,
    ropeRow,
    -0.02,
    92,
  );
}

/** Waterline moss & fouling along the sloop hull and deck at age >= 2. */
function buildHullMoss(spec: SloopSpec): void {
  const { paint, draw, age, decay, profile, pose, mastZ, deckY } = spec;
  if (age < 2) return;
  for (const [idx, u] of [0.22, 0.5, 0.78].entries()) {
    const pt = new Vector3(...hullPoint(profile, 1, u, 0.42))
      .applyMatrix4(pose)
      .toArray();
    paint.part("waterfront/waterline", (idx + 2) % 6, waterfrontWaterlineBand, {
      bag: "leaves",
      p: [pt[0], 0.04, pt[2]],
      turn: draw() * TAU,
      size: profile.beam * 0.58,
      mark: 0.36,
      full: lerp(0.45, 1, decay),
      row: R.moss,
      tone: -0.1,
    });
  }
  if (age < 4) return;
  const capAt = new Vector3(0.1, deckY + 0.08, mastZ - 0.3)
    .applyMatrix4(pose)
    .toArray();
  paint.part("waterfront/moss-cap", 4, waterfrontMossCap, {
    bag: "leaves",
    p: capAt,
    turn: draw() * TAU,
    size: 0.48,
    full: 1,
    row: R.moss,
    tone: -0.08,
  });
}

/** Builds a graceful moored coastal sailboat with furled sail, rigging, buoy, and riding lantern. */
export function sailboat(asked: SailboatAsked, parts: Parts): Form {
  const { weight, age, seed, hullColor = "cream" } = asked;
  const draw = drawsFrom(seed * 257 + 83);
  const paint = new Paint(parts);
  const decay = DECAY_BY_AGE[age];

  const length = byWeight([3.9, 4.5, 5.1, 5.8, 6.5], weight);
  const beam = byWeight([1.45, 1.62, 1.8, 2.0, 2.2], weight);
  const depth = byWeight([0.76, 0.82, 0.88, 0.96, 1.04], weight);
  const profile: HullProfile = {
    length,
    beam,
    depth,
    keelY: -0.32,
    transom: 0.48,
    bowRise: 0.32,
    sternRise: 0.18,
    clinker: false,
  };
  const sinkDrop = age >= 4 ? -0.16 : -decay * 0.06;
  const listRoll = age >= 4 ? -0.34 : -decay * 0.09;
  const listPitch = age >= 4 ? 0.08 : decay * 0.03;
  const hullPose = new Matrix4()
    .makeTranslation(0, sinkDrop, -0.35)
    .multiply(new Matrix4().makeRotationY(0.14))
    .multiply(new Matrix4().makeRotationZ(listRoll))
    .multiply(new Matrix4().makeRotationX(listPitch));

  const palette = SLOOP_PALETTES[hullColor];
  const isRuined = age >= 4;
  buildHullShell(paint, profile, hullPose, {
    topside: isRuined ? R.slate : palette.topside,
    stripe: isRuined ? R.bone : palette.stripe,
    boot: isRuined ? R.earth : palette.boot,
    interior: R.timber,
    trim: R.timber,
    decay,
  });

  const mastZ = length * 0.14;
  const mastSt = hullStation(profile, 0.64);
  const mastH = byWeight([3.6, 4.15, 4.7, 5.3, 5.9], weight);
  const boomLen = length * 0.56;
  const lamps: Lamp[] = [];
  const spec: SloopSpec = {
    paint,
    draw,
    weight,
    age,
    decay,
    profile,
    pose: hullPose,
    mastZ,
    deckY: mastSt.sheer,
    mastH,
    boomLen,
    lamps,
  };

  buildDeckAndCockpit(spec);
  const { mastTop, breakPt, snappedMastEnd, boomStart, boomTip } =
    buildMastAndSpars(spec);
  buildFurledSail(spec, boomStart, boomTip, breakPt, snappedMastEnd);
  const bowCleatWorld = buildRigging(spec, mastTop);

  // Small stern riding lantern staff & brass lantern (`Lamp` extinguishes at age 4).
  const sternSt = hullStation(profile, 0.04);
  const staffX = -sternSt.halfBeam * 0.52;
  paint.wood.bar(
    [staffX, sternSt.sheer - 0.06, sternSt.z],
    [staffX, sternSt.sheer + 0.96, sternSt.z],
    [0.036, 0.036],
    R.dark,
    0.08,
    hullPose,
  );
  addHangingLantern(paint, draw, lamps, {
    localAt: [staffX, sternSt.sheer + 0.88, sternSt.z + 0.12],
    pose: hullPose,
    age,
    reach: byWeight([5.0, 5.6, 6.3, 7.0, 7.8], weight),
    scale: 0.92,
  });

  buildHullMoss(spec);

  const solids: (Post | Block)[] = [
    {
      at: [0, 0.5, -0.35],
      half: [beam * 0.54, 0.85, length * 0.52],
      turn: 0.14,
    },
  ];
  const stakeAt: Vec3 = [0.55, 0, length * 0.5 + 1.15];
  buildMooringStakeAndBuoy(
    paint,
    draw,
    age,
    decay,
    stakeAt,
    bowCleatWorld,
    solids,
  );
  addWaterlineRipples(
    paint,
    draw,
    [0, -0.35],
    beam * 0.62,
    length * 0.56,
    24 + weight * 4,
    decay,
  );
  return finishWaterfront(paint, weight, solids, lamps, length * 0.5 + 2.2);
}
