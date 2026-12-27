// Shared foundation, budgeting, and mounting helpers for working buildings.

import { type Vec3, drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, turnedOf } from "../bodies.ts";
import type { Age, Form, Weight } from "../form.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import { planed } from "../landmark/grain.ts";
import { Site, type SiteAsked } from "../landmark/site.ts";
import { touch } from "../landmark/touch.ts";
import { gather } from "../landmark/trees.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { type Parts, TINT } from "../paint/paint.ts";
import { spread } from "../paint/touches.ts";
import { normalized } from "../paint/turns.ts";
import {
  MarkBudget,
  type StoneHue,
  budgetFor,
  measureForm,
  mountPart,
} from "../parts/index.ts";
import type { Matrix4 } from "../three.ts";

/** Common input contract shared by every working building. */
export interface BuildingAsked extends Pick<
  SiteAsked,
  "weight" | "age" | "rand" | "land"
> {
  readonly stone?: SiteAsked["stone"];
  readonly roof?: SiteAsked["roof"];
  readonly build?: SiteAsked["build"];
}

/** Lamp reach multiplier by age 0..4 (warm at 0, dimming through 3, extinguished at 4). */
export const LAMP_SCALE = [1, 0.88, 0.66, 0.36, 0] as const;

/** Default site configuration with sensible architectural defaults per building. */
export function openSite(
  asked: BuildingAsked,
  key: string,
  defaults: {
    readonly stone: StoneHue;
    readonly roof: SiteAsked["roof"];
    readonly build: SiteAsked["build"];
  },
  parts: Parts,
): Site {
  const site = new Site(
    {
      stone: asked.stone ?? defaults.stone,
      roof: asked.roof ?? defaults.roof,
      build: asked.build ?? defaults.build,
      weight: asked.weight,
      age: asked.age,
      rand: asked.rand.fork(key),
      ...(asked.land === undefined ? {} : { land: asked.land }),
    },
    parts,
  );
  site.paint.built.grained(planed(site, site.paint.built.draw));
  return site;
}

/** Mounts a shared sub-part Form onto a Site, preserving lamps, solids and paints. */
export function mountOnSite(
  site: Site,
  form: Form,
  at: Vec3 = [0, 0, 0],
  yaw = 0,
): void {
  mountPart(
    {
      paint: site.paint,
      parts: site.parts,
      solids: site.solids,
      lamps: site.lamps,
    },
    form,
    at,
    yaw,
  );
}

/** Applies final stone weathering, crown gathering, monument MarkBudget, and Form assembly. */
export function finishBuilding(
  site: Site,
  frontZ: number,
  weight: Weight,
): Form {
  const budget = budgetFor("monument", weight);
  touch(site, budget * 0.08);
  for (const one of site.more) gather(site, one);
  if (site.isRuined) site.lamps.length = 0;
  const paints = [site.paint, ...site.more];
  new MarkBudget(paints, budget, site.cover.uses).keep();
  site.cover.settle();
  const size = measureForm(paints);
  return {
    paints,
    ...size,
    sink: 1.2,
    solids: site.solids,
    lamps: site.lamps,
    front: { at: [0, 0, Math.max(frontZ, size.radius + 1.4)], turn: 0 },
  };
}

/** Adds an age-scaled night lamp if the building is not ruined (age < 4). */
export function addNightLamp(
  site: Site,
  at: Vec3,
  baseReach: number,
  age: Age,
): void {
  const reach = baseReach * LAMP_SCALE[age];
  if (reach > 0) site.lamps.push({ at, reach });
}

/** Shared mossy weathering tuft part (24 marks <= 64). */
export function mossTuft(marks: Marks, draw: Draw): void {
  for (const [x, z] of spread(24, draw)) {
    const s = lerp(0.11, 0.24, draw());
    marks.add({
      p: [x * 0.72, 0.02 + draw() * 0.09, z * 0.72],
      n: normalized([x * 0.3, 0.92, z * 0.3]),
      dir: [wobble(draw, 1), 0.2, wobble(draw, 1)],
      w: s,
      h: s * 0.76,
      mark: oneOf([MARK.ragged, MARK.blot, MARK.leaves, MARK.birch], draw),
      row: TINT,
      tone: -0.09 + wobble(draw, 0.1),
      ao: 0.8 + 0.2 * draw(),
      face: 0.4,
      lift: 0.012,
      seed: draw(),
    });
  }
}

/** Sculpted plump burlap grain or flour sack tied at the neck with twine. */
export function grainSack(
  site: Site,
  frame: Matrix4,
  scale: number,
  seed: number,
): void {
  const draw = drawsFrom(seed * 41 + 19);
  const s = scale * lerp(0.92, 1.08, draw());
  const isRotten = site.isRuined && draw() < 0.55;
  let row = R.ochre;
  if (isRotten) row = R.earth;
  else if (draw() < 0.65) row = R.straw;
  const h = (isRotten ? 0.34 : 0.62) * s;
  const r = (isRotten ? 0.3 : 0.25) * s;
  const profile: readonly (readonly [number, number])[] = isRotten
    ? [
        [r * 0.88, 0],
        [r * 1.15, h * 0.35],
        [r * 0.92, h * 0.78],
        [r * 0.45, h],
      ]
    : [
        [r * 0.78, 0],
        [r * 1.06, h * 0.28],
        [r * 1.0, h * 0.64],
        [r * 0.56, h * 0.82],
        [r * 0.34, h * 0.89],
        [r * 0.58, h * 1.04],
        [r * 0.14, h * 1.06],
      ];
  const sack = turnedOf(profile, 10)
    .scaled(1, 1, 0.78)
    .turnedZ(wobble(draw, 0.16))
    .turnedX(wobble(draw, 0.14));
  site.carver(frame).add(sack, row, -0.04 + wobble(draw, 0.08));
  if (!isRotten) {
    const tie = cylinderOf(r * 0.38, r * 0.38, 0.04 * s, 8).shifted(
      0,
      h * 0.88,
      0,
    );
    site.carver(frame).add(tie, R.dark, 0.04);
  }
}

/** Coopered oak barrel with iron hoops standing upright or resting on its side. */
export function oakBarrel(
  site: Site,
  frame: Matrix4,
  scale: number,
  seed: number,
): void {
  const draw = drawsFrom(seed * 73 + 7);
  const h = 0.74 * scale;
  const r = 0.26 * scale;
  const outline: readonly (readonly [number, number])[] = [
    [r * 0.84, 0],
    [r * 1.02, h * 0.3],
    [r * 1.04, h * 0.5],
    [r * 1.02, h * 0.7],
    [r * 0.84, h],
  ];
  const carver = site.carver(frame);
  carver.add(turnedOf(outline, 10), R.timber, -0.04 + wobble(draw, 0.06));
  for (const frac of [0.16, 0.84]) {
    const hr = r * 0.94;
    const hoop = cylinderOf(hr, hr, 0.045 * scale, 10).shifted(0, h * frac, 0);
    carver.add(hoop, R.dark, 0.08);
  }
}

/** Places a subtle grass/weed tuft in stone joints or overgrown steps. */
export function jointGrass(
  site: Site,
  at: Vec3,
  count: number,
  spreadR: number,
  draw: Draw,
): void {
  for (let i = 0; i < count; i++) {
    site.paint.bags.leaves.add({
      p: [
        at[0] + wobble(draw, spreadR),
        at[1] + 0.04 + draw() * 0.08,
        at[2] + wobble(draw, spreadR),
      ],
      n: UP,
      dir: [wobble(draw, 0.45), 1, wobble(draw, 0.45)],
      w: lerp(0.08, 0.16, draw()),
      h: lerp(0.022, 0.042, draw()),
      mark: MARK.streak,
      row: draw() < 0.55 ? R.lawn : R.moss,
      tone: -0.08 + wobble(draw, 0.08),
      face: 0.82,
      seed: draw(),
    });
  }
}

/** Builds a dressed corner quoin column along one vertical edge of a rectangular wall. */
export function quoinColumn(
  site: Site,
  frame: Matrix4,
  low: number,
  high: number,
  seed: number,
  out = 0.045,
): void {
  const draw = drawsFrom(seed * 29 + 11);
  const { trim, main, step, tone } = site.hue;
  const val = step + (trim === main ? tone : 0) - 0.04;
  let idx = 0;
  for (let y = low + 0.2; y < high - 0.12; y += 0.38) {
    const isLong = idx % 2 === 0;
    idx++;
    if (draw() < site.decay * 0.14) continue;
    const w = isLong ? 0.48 : 0.3;
    const d = isLong ? 0.3 : 0.48;
    const pose = within(frame, frameAt(0, y, 0, 0));
    site
      .joiner(pose)
      .add(
        boxOf(w, 0.36, d).shifted(w * 0.5 - out, 0, -d * 0.5 + out),
        trim,
        val + wobble(draw, 0.06),
      );
  }
}

/** Places a dark unlit window or glazed opening safely (dark slate at age 4, never glows). */
export function addDarkSlateBacking(
  site: Site,
  frame: Matrix4,
  w: number,
  h: number,
  z = -0.05,
): void {
  site
    .carver(frame)
    .add(boxOf(w, h, 0.08).shifted(0, h * 0.5, z), R.dark, -0.06);
}

/** Places a warm hanging lantern on a short timber/iron wall bracket (extinguished at age 4). */
export function wallLantern(
  site: Site,
  frame: Matrix4,
  age: Age,
  reach: number,
): void {
  const joiner = site.joiner(frame);
  const carver = site.carver(frame);
  joiner.box([0, 0.14, 0], [0.08, 0.34, 0.05], R.dark, 0.08);
  joiner.box([0, 0.28, 0.18], [0.045, 0.045, 0.4], R.dark, 0.08);
  joiner.bar([0, 0.02, 0.02], [0, 0.26, 0.26], 0.032, R.dark, 0.08);
  carver.add(
    cylinderOf(0.03, 0.13, 0.11, 6).shifted(0, 0.19, 0.36),
    R.dark,
    0.08,
  );
  carver.add(
    cylinderOf(0.11, 0.08, 0.06, 6).shifted(0, -0.14, 0.36),
    R.dark,
    0.06,
  );
  if (site.isRuined) {
    carver.add(
      boxOf(0.1, 0.16, 0.1).turnedZ(0.28).shifted(0, 0.01, 0.36),
      R.slate,
      -0.14,
    );
    return;
  }
  const tones = [0.36, 0.28, 0.14, -0.04, -0.3] as const;
  carver.add(
    cylinderOf(0.095, 0.08, 0.26, 6).shifted(0, 0.02, 0.36),
    R.lamp,
    tones[age],
  );
  addNightLamp(site, placeIn(frame, 0, -0.1, 0.45), reach, age);
}
