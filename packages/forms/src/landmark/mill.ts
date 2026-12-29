// The windmill: great sails before a tapering body, turned to the wind by its tail.
// The least of them is a stout stub of a mill.

import { TAU, type Vec3, add, clamp, lerp, oneOf } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { cylinderOf } from "../bodies.ts";
import { frameAt, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import { Matrix4 } from "../three.ts";
import { footBeds } from "./beds.ts";
import { corbels, ring } from "./courses.ts";
import { floor, steps, strew, terrace } from "./ground.ts";
import { house } from "./house.ts";
import { roundRoof } from "./roofs.ts";
import { balcony, fit, winding, withDoor } from "./round.ts";
import { sails } from "./sails.ts";
import {
  type Opening,
  type Profile,
  type Sheet,
  brokenTop,
  drumOf,
  sheetOf,
  turnOf,
  turned,
} from "./sheet.ts";
import { type Site, at5, range, seedOf } from "./site.ts";
import { plant } from "./trees.ts";
import { raise, roundWall } from "./walls.ts";

/** Three ways to build a mill: a tower of stone all the way up, a boarded smock on a stone foot, or a tower of stone with a barn beside it. */
const PLANS = ["smock", "tower", "barn"] as const;
const EIGHTH = TAU / 8;

class Mill {
  readonly #site: Site;
  readonly #draw: Draw;
  readonly #radius: number;
  readonly #high: number;
  readonly #neck: number;
  readonly #seed: number;
  readonly #side: Side;
  readonly #raised: number;
  readonly #terrace: number;
  readonly #isPlastered: boolean;
  readonly #plan: (typeof PLANS)[number];
  readonly #wings: number;
  readonly #base: Matrix4;
  /** How high its gallery is, or 0 without one. A smock begins there. */
  readonly #stage: number;

  constructor(site: Site) {
    const { rank, isSlender, isRuined } = site;
    const draw = site.draws("shape");
    this.#site = site;
    this.#draw = draw;
    this.#radius =
      at5([1.6, 2.1, 2.7, 3.4, 4.3], rank) *
      (isSlender ? 0.9 : 1.1) *
      range(draw, 0.96, 1.05);
    this.#high =
      at5([4.2, 6.6, 9.4, 13, 17.5], rank) *
      (isSlender ? 1.1 : 0.92) *
      range(draw, 0.95, 1.06);
    this.#neck = this.#radius * range(draw, 0.62, 0.7);
    this.#seed = seedOf(draw);
    this.#side = draw() < 0.5 ? -1 : 1;
    this.#raised = at5([0, 0, 0.6, 0.8, 1.1], rank);
    this.#terrace = this.#radius + at5([0, 0, 3.4, 4.6, 5.8], rank);
    this.#isPlastered = draw() < 0.6;
    const design = site.design();
    const plan = rank < 2 ? "tower" : oneOf(PLANS, design);
    this.#wings = oneOf([4, 4, 4, 6], design);
    // A smock that fell to ruin was a tower all along.
    this.#plan = plan === "smock" && isRuined ? "tower" : plan;
    const share = this.#isSmock ? 0.34 : 0.36;
    const hasStage = rank >= 3 || this.#isSmock;
    this.#stage = hasStage ? this.#high * share : 0;
    this.#base = frameAt(0, this.#raised, 0, 0);
  }

  get #isSmock(): boolean {
    return this.#plan === "smock";
  }

  get #profile(): Profile {
    const radius = this.#radius;
    const neck = this.#neck;
    if (this.#isSmock) {
      return [
        [radius * 1.1, -0.6],
        [radius * 1.04, 0.6],
        [radius, this.#stage],
      ];
    }
    return [
      [radius * 1.1, this.#raised > 0 ? -0.4 : -1.6],
      [radius * 1.02, 0.6],
      [lerp(radius, neck, 0.62), this.#high * 0.56],
      [neck, this.#high],
    ];
  }

  get #way(): Opening {
    const { rank } = this.#site;
    return {
      t: 0,
      v: 0.1,
      w: 1.05 + rank * 0.08,
      h: 1.95 + rank * 0.13,
      isArched: true,
      kind: "door",
      hasPortal: rank > 0,
    };
  }

  build(): number {
    const site = this.#site;
    const { rank } = site;
    const seed = this.#seed;
    const raised = this.#raised;
    const front =
      raised > 0
        ? Math.max(
            this.#terrace + 2,
            terrace(site, {
              radius: this.#terrace,
              high: raised,
              seed: seed + 1,
              gate: 2 + 0.3 * rank,
              n: 14 + rank * 5,
            }) + 1.1,
          )
        : this.#radius + 2;
    const inner = site.draws("dress");
    const way = this.#way;
    const windows = this.#windows();
    const body = this.#body(way, windows, inner);
    if (this.#stage > 0 && !site.isRuined) this.#gallery(body, inner);
    if (this.#isSmock) this.#smock(windows, inner);
    this.#wheel(body, inner);
    if (rank >= 2) this.#yard();
    const step = body.frameAt(0, 0, rank > 0 ? 0.22 : -0.1);
    steps(site, step, { wide: way.w + 0.9, rise: 0.36, seed });
    footBeds(site, site.draws("beds"), this.#radius * 1.08, {
      n: 9 + rank * 3,
      y: raised > 0 ? raised - 0.05 : 0,
      clear: 0.55,
    });
    if (site.isDerelict) this.#strew();
    return front;
  }

  #windows(): Opening[] {
    const { rank } = this.#site;
    const climbing = {
      from: 2.7,
      to: this.#high,
      every: 2.3,
      w: 0.5 + rank * 0.03,
      h: 0.92 + rank * 0.04,
      start: 0.05,
      turn: 0.29,
      slits: 0.8,
      stairs: rank >= 3 ? 2 : 1,
    };
    return winding(this.#site.draws("windows"), climbing);
  }

  #body(way: Opening, windows: readonly Opening[], draw: Draw): Sheet {
    const site = this.#site;
    const { rank, isRuined } = site;
    const high = this.#high;
    const seed = this.#seed;
    const stage = this.#stage;
    const profile = this.#profile;
    const whole = drumOf(this.#base, profile, { seed });
    const all = withDoor(whole, way, windows);
    const openings = this.#isSmock
      ? all.filter(({ v, h }) => v + h < stage - 0.5)
      : all;
    const wall = roundWall(site, this.#base, profile, seed, {
      openings,
      skin: this.#isPlastered ? "plaster" : "stone",
      top: isRuined
        ? brokenTop(whole, seed, high * 0.5, high * 0.96, {
            breach: 0.5 - this.#side * 0.27,
            wide: 0.26,
          })
        : undefined,
      holes: site.isFailing ? 0.72 : undefined,
      thick: 0.4 + rank * 0.05,
      ledges: [high, ...(stage > 0 ? [stage] : [])],
      ivy: at5([0.4, 0.42, 0.3, 0.16, 0.24], site.care),
      per: 390 - rank * 45,
      leaf: 0.078 + rank * 0.006,
    });
    const { sheet, field, standing } = wall;
    if (isRuined && field !== undefined) {
      site.ring(sheet, field, high * 0.5 + this.#raised, 0.4);
    } else site.post(0, 0, this.#radius * 1.08, high + this.#raised);
    const how = { standing, lit: 0.4, box: 0.5, shutter: 0.55 };
    fit(site, sheet, openings, draw, how);
    ring(site, sheet, 0.22, {
      h: 0.44,
      out: 0.1,
      deep: 0.36,
      seed,
      gone: site.decay * 0.12,
      from: 0.07,
      till: 0.93,
    });
    return sheet;
  }

  /** A walk of boards round it, to set the sails from. */
  #gallery(body: Sheet, draw: Draw): void {
    const stage = this.#stage;
    const inner = body.radius(stage);
    const at = within(this.#base, frameAt(0, stage, 0, 0));
    balcony(this.#site, at, inner, inner + 1.25, draw);
    const beam = { h: 0.2, out: 0.12, seed: this.#seed, row: R.timber };
    ring(this.#site, body, stage - 0.2, beam);
  }

  /** Eight boarded sides that lean in from the stage to the cap. */
  #smock(windows: readonly Opening[], draw: Draw): void {
    const site = this.#site;
    const stage = this.#stage;
    const radius = this.#radius;
    const neck = this.#neck;
    const tall = this.#high - stage;
    const openings = windows
      .filter(({ v, kind }) => v > stage + 0.7 && kind === "window")
      .map((o) => ({ ...o, v: o.v - stage, isArched: false }));
    const at = within(this.#base, frameAt(0, stage, 0, 0));
    const eight = sheetOf(at, {
      at: (t, y) => {
        const a = t * TAU;
        const k = clamp(y / tall);
        const off = (turned(a / EIGHTH) - 0.5) * EIGHTH;
        const c = Math.cos(Math.PI / 8) / Math.cos(off);
        const wide = lerp(radius * 1.05, neck, k ** 0.85) + 0.04;
        const d = wide * lerp(c, 1, 0.12);
        return [Math.sin(a) * d, y, Math.cos(a) * d];
      },
      low: 0,
      high: tall,
      long: (y) => TAU * lerp(radius, neck, y / tall),
      isClosed: true,
      find: ([x, y, z]) => [turnOf(Math.atan2(x, z)), y],
    });
    raise(site, eight, this.#seed + 40, {
      openings,
      skin: "boards",
      thick: 0.2,
      hasInside: false,
      ledges: [tall],
      base: -4,
      ivy: 0.1 + 0.25 * site.wild,
      from: 0,
      cell: 0.24,
      holes: site.isFailing ? 0.72 : undefined,
      tone: 0.02,
    });
    const how = { lit: 0.6, box: 0.5, shutter: 0.4, deep: 0.1 };
    fit(site, eight, openings, draw, how);
    for (let i = 0; i < 8; i++) {
      const corner = (k: number): Vec3 => eight.at(i / 8, (tall * k) / 8);
      for (let k = 0; k < 8; k++) {
        const [a, b] = [corner(k), corner(k + 1.02)];
        site.joiner().bar(a, b, 0.17, R.timber, 0.02);
      }
    }
  }

  /** The cap with its sails, or in a ruin what has come of them. */
  #wheel(body: Sheet, inner: Draw): void {
    const site = this.#site;
    const { rank } = site;
    const draw = this.#draw;
    const neck = this.#neck;
    const long =
      at5([2.7, 4.3, 6.1, 8.1, 10.4], rank) * range(draw, 0.95, 1.05);
    const tall = neck * range(draw, 1.15, 1.5);
    const spin = range(draw, 0.2, 1.35);
    const wings = this.#wings;
    if (site.isRuined) {
      this.#fallen(long, inner);
      return;
    }
    this.#cap(body, tall);
    const y = this.#raised + this.#high + tall * 0.36;
    const z = neck * 1.05 + 0.75 + rank * 0.12;
    this.#brow(y, z);
    const own = site.draws("sails");
    if (rank > 0) this.#tail(own);
    const speed = range(
      own,
      at5([0, 0.18, 0.21, 0.35, 0.4], site.care),
      at5([0, 0.22, 0.27, 0.43, 0.5], site.care),
    );
    const phase = range(own, 0, TAU);
    const wheel = {
      long: long * (wings > 4 ? 0.92 : 1),
      start: spin,
      arms: Array.from({ length: wings }, (_, i) => i),
      of: wings,
      speed,
      phase,
    };
    sails(site, frameAt(0, y, z, 0), wheel, own);
  }

  /** One wheel of sails lies where it fell, leaning on the wall, and a tree has come up inside. */
  #fallen(long: number, draw: Draw): void {
    const site = this.#site;
    const { rank } = site;
    const radius = this.#radius;
    const raised = this.#raised;
    const inside = within(this.#base, frameAt(0, 0.25, 0, 0));
    const turf = { seed: this.#seed, tone: -0.14, tufts: 60 };
    floor(site, inside, radius * 0.9, turf);
    plant(site, draw, {
      x: 0,
      y: raised + 0.2,
      z: 0,
      kind: "lime",
      scale: clamp(this.#high * 0.085, 0.4, 1.15),
      leaves: 4000 + rank * 3500,
    });
    const lies = within(
      frameAt(
        this.#side * radius * 0.75,
        raised + long * 0.6,
        radius + long * 0.3,
        this.#side * 0.3,
      ),
      new Matrix4().makeRotationX(-0.42),
    );
    const left = { arms: [0, 1, 2], of: 4, foot: 2 };
    const wheel = { long: long * 0.92, start: 0.35, ...left };
    sails(site, lies, wheel, site.draws("sails"));
  }

  #cap(body: Sheet, tall: number): void {
    const site = this.#site;
    const high = this.#high;
    const neck = this.#neck;
    const seed = this.#seed;
    const smockHead = [
      [neck, high - 1],
      [neck, high],
    ] as const;
    const head = this.#isSmock ? drumOf(this.#base, smockHead, { seed }) : body;
    if (!this.#isSmock) {
      corbels(site, body, high, { h: 0.36, out: 0.3, every: 0.7, seed });
    }
    const curb = { h: 0.2, deep: 0.5, out: 0.32, row: R.timber };
    ring(site, head, high + 0.06, { ...curb, seed });
    roundRoof(site, frameAt(0, this.#raised + high + 0.12, 0, 0), {
      radius: neck * 1.05,
      tall,
      seed: seed + 5,
      shape: oneOf(["onion", "dome", "onion"] as const, this.#draw),
      over: 0.32,
      green: 0.16,
    });
  }

  /** The brow the axle comes out of, and the axle. */
  #brow(y: number, z: number): void {
    const neck = this.#neck;
    const wide = neck * 1.05;
    const joiner = this.#site.joiner(frameAt(0, y, 0, 0));
    const brow: Vec3 = [neck * 0.62, neck * 0.62, wide * 0.6];
    joiner.box([0, -0.05, wide * 0.92], brow, R.timber, -0.02);
    const lid: Vec3 = [neck * 0.86, 0.12, wide * 0.72];
    joiner.box([0, neck * 0.32, wide * 0.95], lid, R.timber, 0.05);
    const thick = 0.16 + this.#site.rank * 0.025;
    const axle = cylinderOf(thick, thick, z - wide * 0.5, 12)
      .turnedX(Math.PI / 2)
      .shifted(0, 0, (z + wide * 0.5) / 2);
    joiner.add(axle, R.timber, -0.08);
  }

  /** Braces from the back of the cap down to the ground, to push the whole head round to the wind. */
  #tail(draw: Draw): void {
    const neck = this.#neck;
    const y = this.#raised;
    const top = y + this.#high;
    const z = -this.#radius - 1.4 - this.#high * 0.12;
    const foot: Vec3 = [0, y + 0.8, z];
    const carver = this.#site.carver();
    for (const s of SIDES) {
      const from: Vec3 = [s * neck, top + 0.2, -neck * 0.5];
      const to = add(foot, [s * 0.12, 0, 0]);
      carver.bar(from, to, 0.17, R.timber, -0.02 + draw() * 0.05);
    }
    carver.bar([0, top + 0.5, -neck * 1.1], foot, 0.2, R.timber, 0);
    const [left, right]: [Vec3, Vec3] = [
      [-0.8, foot[1], z],
      [0.8, foot[1], z],
    ];
    carver.bar(left, right, 0.12, R.timber, 0.06);
    carver.bar(foot, [0, y - 0.6, z], 0.14, R.timber, -0.02);
  }

  #strew(): void {
    const { rank, isRuined } = this.#site;
    strew(this.#site, {
      side: this.#side > 0 ? -1 : 1,
      radius: this.#radius,
      raised: this.#raised,
      terrace: this.#terrace,
      many: (isRuined ? 14 : 5) + rank * 4,
      size: 0.5 + rank * 0.05,
    });
  }

  /** The house of the miller, and a tree across from it. */
  #yard(): void {
    const site = this.#site;
    const { rank } = site;
    const draw = site.draws("house");
    const raised = this.#raised;
    const isBarn = this.#plan === "barn";
    const a = this.#side * range(draw, 1.4, 1.75);
    const w = (3 + rank * 0.4) * (isBarn ? 1.25 : 1);
    const l = (3.8 + rank * 0.5) * (isBarn ? 1.7 : 1);
    const d = this.#radius + w * 0.4;
    const at = frameAt(Math.sin(a) * d, 0, Math.cos(a) * d - 0.3, a * 0.1);
    const frame = within(this.#base, at);
    house(site, frame, {
      w,
      l,
      h: 2.35,
      rise: w * range(draw, 0.75, 0.95),
      seed: this.#seed + 21,
      foot: -raised - 1.4,
      isTimbered: draw() < 0.6,
      hasDoor: true,
      ivy: 0.3,
    });
    const { elements: e } = frame;
    site.solids.push({
      at: [e[12], raised + 1.4, e[14]],
      half: [w / 2, 1.6, l / 2],
      turn: a * 0.1,
    });
    plant(site, draw, {
      x: -this.#side * (this.#terrace - 1.7),
      y: raised - 0.1,
      z: -this.#terrace * 0.3,
      kind: oneOf(["lime", "oak"] as const, draw),
      scale: 0.34 + rank * 0.08,
      leaves: 5000 + 2500 * rank,
    });
  }
}

/** Raises a windmill, and says how far before its middle one arrives. */
export const mill = (site: Site): number => new Mill(site).build();
