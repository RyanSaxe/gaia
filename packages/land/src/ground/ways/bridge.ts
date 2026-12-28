// Where a way meets water: two logs with boards across them, or flat stones standing
// just clear of the water.

import { MARK, R, boxOf, normalized, poseOf } from "@gaia/forms";
import { type Vec3, lerp, oneOf, smooth } from "@gaia/numbers";
import { type Draw, UP } from "../../relief/stones.ts";
import type { Row } from "../covers.ts";
import { slabLine } from "../masonry.ts";
import { type Site, blades, wornTop } from "./site.ts";
import type { Crossing } from "./tracks.ts";
import { deckOf, topAt } from "./deck.ts";

/** A crossing while it is built, in meters along it and across it. */
class Span {
  readonly site: Site;
  readonly draw: Draw;
  readonly c: Crossing;
  readonly care: number;
  /** The way along it and the way across it, over the ground. */
  readonly along: Vec3;
  readonly across: Vec3;

  constructor(site: Site, c: Crossing, draw: Draw) {
    this.site = site;
    this.c = c;
    this.draw = draw;
    this.care = site.ways.field.one("quality", c.x, c.z);
    const dx = Math.sin(c.turn);
    const dz = Math.cos(c.turn);
    this.along = [dx, 0, dz];
    this.across = [dz, 0, -dx];
  }

  /** A number from -0.5 to 0.5 times `much`. */
  stray(much: number): number {
    return (this.draw() - 0.5) * much;
  }

  at(u: number, v: number, y: number): Vec3 {
    const { c, along, across } = this;
    return [
      c.x + along[0] * u + across[0] * v,
      y,
      c.z + along[2] * u + across[2] * v,
    ];
  }

  ground(p: Vec3): number {
    return this.site.ways.field.ground.height(p[0], p[2]);
  }

  tipped(): Vec3 {
    return [this.stray(0.08), 1, this.stray(0.08)];
  }
}

/** Flat stones to walk on. */
function stonesAcross(span: Span): void {
  const { site, draw, c, across } = span;
  const n = Math.max(2, Math.round((c.half * 2) / 0.62));
  for (let i = 0; i <= n; i++) {
    const u = lerp(-c.half - 0.1, c.half + 0.1, i / n) + span.stray(0.08);
    const p = span.at(u, span.stray(0.3), 0);
    const a = 0.26 + 0.1 * draw();
    const low = span.ground(p);
    const y = Math.max(c.level + 0.07 + 0.05 * draw(), low + 0.03);
    const along: Vec3 = [
      across[0] + span.stray(0.6),
      0,
      across[2] + span.stray(0.6),
    ];
    const at: Vec3 = [p[0], y, p[2]];
    const line = slabLine(draw, a, a * (0.7 + 0.2 * draw()));
    const up = span.tipped();
    const row = oneOf(["stone", "earth"] as const, draw);
    const tone = -0.03 + span.stray(0.07);
    site.stones.lay(line, { at, along, up }, row, tone, {
      lip: 0.03,
      thick: Math.max(0.3, y - low + 0.15),
      bump: 0.012,
      seed: draw() * 50,
    });
    wornTop(site, draw, { at, along }, [a, a * 0.75], 0.3);
  }
}

/** The deck of a bridge while it is built. */
interface Boards {
  /** Half its length and half its width. */
  readonly reach: number;
  readonly wide: number;
  /** The height at which its boards lie on the bearers, so far along it. */
  readonly high: (u: number) => number;
}

/** Lowest ground height across the bridge width at a station `u`. */
function bankLowAt(span: Span, u: number, wide: number): number {
  return Math.min(
    span.ground(span.at(u, -wide * 0.75, 0)),
    span.ground(span.at(u, 0, 0)),
    span.ground(span.at(u, wide * 0.75, 0)),
  );
}

/** Grounds a bridge end into its grassy bank lip with a buried timber sill and sloped approach apron. */
function bankEndOn(span: Span, { reach, wide, high }: Boards, e: number): void {
  const { site, along, across } = span;
  const { wood } = site.paint;
  const uEdge = e * (reach - 0.04);
  const deckY = high(e * reach);
  const low = bankLowAt(span, uEdge, wide);
  const sillH = Math.max(0.18, deckY - low + 0.24);
  const sillPose = poseOf(
    across,
    UP,
    along,
    span.at(uEdge, 0, deckY - sillH / 2 - 0.02),
  );
  wood.add(boxOf(wide * 2.04, sillH, 0.2).under(sillPose), R.bark, -0.1);
  // Sloped entry apron bridges any step between the end plank and the grassy bank.
  const uOut = e * (reach + 0.28);
  const outGround = bankLowAt(span, uOut, wide);
  const drop = Math.max(0.03, deckY - (outGround - 0.03));
  const pitch = Math.atan2(drop, 0.32);
  const cos = Math.cos(pitch);
  const sin = Math.sin(pitch) * e;
  const rampAlong = normalized([along[0] * cos, -sin, along[2] * cos]);
  const rampUp = normalized([along[0] * sin, cos, along[2] * sin]);
  const rampPose = poseOf(
    across,
    rampUp,
    rampAlong,
    span.at(e * (reach + 0.12), 0, deckY - drop * 0.5),
  );
  wood.add(
    boxOf(wide * 2.02, 0.055, Math.hypot(0.32, drop)).under(rampPose),
    R.timber,
    -0.02 + span.stray(0.08),
  );
  tuftsAbout(span, span.at(uOut, span.stray(wide * 0.5), 0));
}

/** Two bearers in short straight lengths follow the sag, and rest at both ends on stones let into the bank. */
function bearersOn(span: Span, boards: Boards): void {
  const { reach, wide, high } = boards;
  const { site, draw, c, across } = span;
  const { wood } = site.paint;
  const spans = c.half > 1.3 ? 4 : 2;
  const end = (k: number): number =>
    lerp(-reach - 0.14, reach + 0.14, k / spans);
  for (const v of [-0.7, 0.7]) {
    const bearerY = (u: number, isEnd: boolean): number => {
      const y = high(u) - 0.1;
      if (!isEnd) return y;
      return Math.min(y, span.ground(span.at(u, v * wide, 0)) - 0.06);
    };
    for (let k = 0; k < spans; k++) {
      const [a, b] = [end(k), end(k + 1)];
      wood.bar(
        span.at(a, v * wide, bearerY(a, k === 0)),
        span.at(b, v * wide, bearerY(b, k === spans - 1)),
        [0.13, 0.13],
        R.bark,
        -0.08,
      );
    }
  }
  for (const e of [-1, 1]) {
    bankEndOn(span, boards, e);
    for (const v of [-0.72, 0.74]) {
      const p = span.at(e * (reach - 0.22 + 0.08 * draw()), v * wide, 0);
      const a = 0.22 + 0.08 * draw();
      const low = span.ground(p);
      const y = Math.max(low + 0.02, high(e * reach) - 0.19);
      const line = slabLine(draw, a, a * 0.8);
      const bed = {
        at: [p[0], y, p[2]],
        along: across,
        up: span.tipped(),
      } as const;
      site.stones.lay(line, bed, "stone", -0.06 + span.stray(0.06), {
        lip: 0.03,
        thick: Math.max(0.3, y - low + 0.2),
        bump: 0.012,
        seed: draw() * 50,
      });
      tuftsAbout(span, p);
    }
  }
}

/** A few tufts on the bank round the foot of a bridge. */
function tuftsAbout({ site, draw, c }: Span, [x0, , z0]: Vec3): void {
  const { height } = site.ways.field.ground;
  for (let k = 0; k < 5; k++) {
    const x = x0 + (draw() - 0.5) * 0.7;
    const z = z0 + (draw() - 0.5) * 0.7;
    const y = height(x, z);
    if (y <= c.level) continue;
    const long = 0.1 + 0.16 * draw();
    blades(site, draw, [x, y, z], { long, tone: -0.02, spread: 0.12 });
  }
}

/** A rail along one side, with posts a stride and a half apart. Nobody mends it where nobody cares. */
function railOn(span: Span, { reach, wide, high }: Boards, side: number): void {
  const { site, draw, care } = span;
  const { wood } = site.paint;
  const posts = Math.max(1, Math.round((2 * reach) / 1.6));
  const foot = (k: number): number =>
    lerp(-reach + 0.1, reach - 0.1, k / posts);
  const out = side * (wide + 0.03);
  for (let k = 0; k <= posts; k++) {
    const u = foot(k);
    const y = high(u);
    const isBroken = draw() < 0.6 * smooth(0.42, 0.05, care);
    const tall = isBroken ? 0.3 + 0.3 * draw() : 0.88 + 0.06 * draw();
    const lean = span.stray(0.03 + 0.2 * smooth(0.5, 0, care));
    const isGone = draw() < 0.7 * smooth(0.45, 0.05, care);
    wood.bar(
      span.at(u, side * wide, y - 0.2),
      span.at(u + lean, out, y + tall),
      [0.07, 0.07],
      R.timber,
      -0.02 + span.stray(0.05),
    );
    if (k === posts || isGone) continue;
    const next = foot(k + 1);
    for (const [h, w] of [
      [0.84, 0.05],
      [0.45, 0.042],
    ] as const) {
      const from = span.at(u - 0.06, out, y + h + span.stray(0.03));
      const to = span.at(next + 0.06, out, high(next) + h + span.stray(0.03));
      wood.bar(from, to, [w, w], R.timber, 0.02 + span.stray(0.05));
    }
  }
}

/** The boards. Where nobody cares some lie askew, and over the water some are lost. */
function boardsOn(span: Span, { reach, wide, high }: Boards): void {
  const { site, draw, c, care, along, across } = span;
  const { paint } = site;
  for (let u = -reach; u < reach;) {
    const w = 0.13 + 0.07 * draw();
    const m = u + w / 2;
    const isLost = Math.abs(m) < c.half && draw() < 0.3 * smooth(0.45, 0, care);
    const a = wide + 0.05 * draw();
    const b = wide + 0.05 * draw();
    const y = high(m) + span.stray(0.016);
    const turn = span.stray(0.05 + 0.2 * smooth(0.5, 0, care));
    const tone = 0.03 + span.stray(0.12);
    const row: Row = draw() < 0.3 ? "bark" : "timber";
    u += w + 0.012 + 0.012 * draw();
    if (isLost) continue;
    const pose = poseOf(
      normalized([across[0] + along[0] * turn, 0, across[2] + along[2] * turn]),
      UP,
      normalized([along[0] - across[0] * turn, 0, along[2] - across[2] * turn]),
      span.at(m, (b - a) / 2, y),
    );
    paint.wood.add(boxOf(a + b, 0.05, w).under(pose), R[row], tone);
    for (let i = 0; i < 16; i++) {
      const v = (draw() - 0.5) * 1.7 * wide;
      paint.bags.solids.add({
        p: span.at(m + (draw() - 0.5) * w * 0.8 + turn * v, v, y + 0.028),
        n: UP,
        dir: across,
        w: 0.07 + 0.12 * draw(),
        h: 0.006 + 0.008 * draw(),
        mark: MARK.streak,
        row: R[oneOf(["timber", "timber", "bone", "moss"] as const, draw)],
        tone: tone - 0.02 + span.stray(0.14),
        face: 0,
        lift: 0.004,
        seed: draw(),
      });
    }
  }
}

/** Takes a way over water. */
export function crossOn(site: Site, c: Crossing, draw: Draw): void {
  const span = new Span(site, c, draw);
  if (c.by === "stones") return stonesAcross(span);
  const { height } = site.ways.field.ground;
  const deck = deckOf(c, height);
  const { wide } = deck;
  const high = (u: number): number => topAt(deck, u) - 0.028;
  const boards: Boards = { reach: deck.reach, wide, high };
  bearersOn(span, boards);
  if (c.half > 1.8) {
    // A long deck stands on a trestle in the stream.
    const low = Math.min(height(c.x, c.z), c.level) - 0.3;
    for (const v of [-0.7, 0.7]) {
      const foot = span.at(0, v * wide, low);
      const head = span.at(0, v * wide * 0.96, high(0) - 0.1);
      site.paint.wood.bar(foot, head, [0.13, 0.13], R.bark, -0.1);
    }
  }
  // A cart bridge has a rail on both sides and a footbridge on one.
  const sides = wide > 0.8 ? [-1, 1] : [draw() < 0.5 ? -1 : 1];
  for (const side of sides) railOn(span, boards, side);
  boardsOn(span, boards);
}
