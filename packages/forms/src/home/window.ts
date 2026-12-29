// Windows, from a bright casement with flowers to boards nailed over an empty
// frame.

import { type Draw, wobble } from "../beds/chance.ts";
import {
  type Vec3,
  clamp,
  drawsFrom,
  lerp,
  mix,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { discOf, planeOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Surface } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import type { Joiner } from "./joiner.ts";
import { indoors, reshaped, toned } from "./sheets.ts";
import type { Site } from "./site.ts";
import { ROUND } from "./laying.ts";
import { frameAt, outOf, within } from "./space.ts";
import type { Glazing } from "./traditions.ts";
import { oriented } from "./turns.ts";
import { SIDES, type Side } from "./volumes.ts";
import type { Wall } from "./walls.ts";

/** Whole, not cleaned for long, with panes out, with boards nailed over it, or only a way through a ruined wall. */
export type State = "whole" | "dull" | "broken" | "boarded" | "hole";

export interface Glazed {
  /** An open one has its sashes swung out from a room, and an awning is propped open at its foot. */
  readonly kind?: Glazing | "open" | "awning" | "round";
  /** How many panes it has across and up. */
  readonly nx?: number;
  readonly ny?: number;
  readonly shutter?: number | undefined;
  readonly hasBox?: boolean;
  /** Whether it stands frame to frame with others, without curtains. */
  readonly isSnug?: boolean;
  readonly isSmall?: boolean;
}

/** Its middle and its foot in the frame of its wall, and how wide and high it is. */
export interface Opening {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const GLAZED = {
  kind: "casement",
  nx: 2,
  ny: 3,
  shutter: undefined,
  hasBox: false,
  isSnug: false,
  isSmall: false,
} as const;

/** How wide a window is with all that opens beside it. */
export const breadthOf = (w: number, { shutter, kind }: Glazed): number =>
  w * (shutter !== undefined || kind === "open" ? 2.05 : 1.16);

class Window {
  readonly #site: Site;
  readonly #frame: Matrix4;
  readonly #joiner: Joiner;
  readonly #at: Opening;
  readonly #how: Required<Glazed>;
  readonly #state: State;
  /** The wall it is cut into, unless it stands in a dormer or a drum. */
  readonly #wall: Wall | undefined;
  readonly #draw: Draw;
  readonly #isBroken: boolean;
  /** How high its straight sides go, below an arch. */
  readonly #hy: number;
  /** How far neglect darkens its frame. */
  readonly #dull: number;
  readonly #row: number;

  constructor(
    site: Site,
    frame: Matrix4,
    at: Opening,
    asked: Required<Glazed>,
    state: State,
    wall: Wall | undefined,
  ) {
    const { elements: e } = frame;
    const { x, y, w, h } = at;
    this.#site = site;
    this.#frame = frame;
    this.#joiner = site.joiner(frame);
    this.#at = at;
    this.#state = state;
    this.#wall = wall;
    this.#draw = drawsFrom(
      Math.trunc(
        (x + 9) * 131 + y * 57 + h * 19 + e[12] * 23 + e[14] * 41 + site.seed,
      ),
    );
    this.#isBroken = state === "broken" || state === "boarded";
    const isOpen = asked.kind === "open" || asked.kind === "awning";
    const kind = this.#isBroken && isOpen ? "casement" : asked.kind;
    this.#how = { ...asked, kind, hasBox: asked.hasBox && state === "whole" };
    this.#hy = h - ({ arch: w / 2, round: h / 2 }[kind as string] ?? 0);
    this.#dull = site.dull;
    this.#row = site.t.sash;
  }

  /** Whether one looks into a room, and not at the sky in the glass. */
  get #isRoom(): boolean {
    const { kind } = this.#how;
    return kind === "open" || kind === "awning" || this.#isBroken;
  }

  /** Builds it in, and says whether it has a box of flowers. */
  build(): boolean {
    const { kind, isSnug, hasBox, shutter } = this.#how;
    this.#glass();
    if (kind !== "round" && !isSnug && !this.#isBroken) this.#curtains();
    if (!this.#isRoom && this.#state !== "dull") this.#reflections();
    this.#surround();
    this.#panes();
    if (shutter !== undefined && kind !== "round") this.#shutters(shutter);
    if (hasBox) {
      const { x, y, w } = this.#at;
      flowerBox(
        this.#site,
        this.#joiner,
        [x, y - 0.17, 0.2],
        w + 0.1,
        this.#draw,
      );
    }
    return hasBox;
  }

  /** How far it lies in shade, where the glass gives back sky and trees. */
  get #dusk(): number {
    const wall = this.#wall;
    return 0.3 + (wall !== undefined && !wall.isGable ? 0.25 : 0);
  }

  #glass(): void {
    const { x, y, w, h } = this.#at;
    const isDull = this.#state === "dull";
    const dusk = this.#dusk;
    const sky = (isDull ? 0.12 : 0.22) + 0.16 * this.#draw() + 0.3 * dusk;
    const toneAt = (u: number, v: number): number => {
      if (this.#isBroken) {
        const low = smooth(0.8, 0, v);
        return 0.1 + 0.12 * low + 0.05 * Math.sin(u * 5 + x);
      }
      const streak = Math.abs(v - 0.62 + u * 0.7) - 0.05;
      return (
        -0.37 +
        sky * smooth(0.25, 1.1, v + u * 0.5) +
        0.33 * dusk +
        0.12 * smooth(0.1, 0, streak)
      );
    };
    if (this.#isRoom && !this.#isBroken) {
      this.#room();
      return;
    }
    const glass = reshaped(
      toned(planeOf(w, h, 6, 24), (p) => toneAt(p[0] / w, p[1] / h + 0.5)),
      ([px, py, pz]) => [this.#narrowed(px, py / h + 0.5), py, pz],
    ).shifted(x, y + h / 2, 0.035);
    if (this.#isBroken) {
      // Nobody home: a dark room, far darker than any wall round it, and a few teeth of glass still held by the frame.
      this.#inside(glass, R.dark, 0.16);
      if (this.#state === "broken") this.#teeth();
    } else if (isDull) this.#joiner.add(glass, R.slate, 0.02);
    else this.#joiner.add(glass, R.glass);
  }

  /** Draws the glass in where an arch or a circle bounds it. */
  #narrowed(x: number, v: number): number {
    const { w, h } = this.#at;
    const { kind } = this.#how;
    if (kind === "round") {
      return x * Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2));
    }
    if (kind !== "arch" || v <= this.#hy / h) return x;
    const up = (v * h - this.#hy) / (w / 2);
    return x * Math.sqrt(Math.max(0, 1 - up ** 2));
  }

  #inside(surface: Surface, row: number, tone: number): void {
    this.#joiner.add(indoors(surface, this.#frame), row, tone);
  }

  #teeth(): void {
    if (this.#how.kind === "round") return;
    const { x, y, w, h } = this.#at;
    const draw = this.#draw;
    const many = 2 + Math.trunc(draw() * 3);
    for (let i = 0; i < many; i++) {
      const s = draw() < 0.5 ? -1 : 1;
      const isLow = draw() < 0.6;
      const [ax, ay] = isLow
        ? [wobble(draw, w) * 0.7, 0.01]
        : [(s * w) / 2, h * (0.15 + 0.5 * draw())];
      const k = 0.07 + 0.13 * draw();
      const tooth: readonly (readonly [number, number])[] = isLow
        ? [
            [-k * 0.6, 0],
            [k * 0.6, 0],
            [wobble(draw, k), k * 1.5],
          ]
        : [
            [0, -k * 0.7],
            [0, k * 0.7],
            [-s * k * 1.3, wobble(draw, k)],
          ];
      const corners = tooth.map(([tx, ty]) => [
        x + ax + tx,
        y + ay + ty,
        0.045,
      ]);
      const isTurned = !isLow && s < 0;
      const surface = new Surface(
        Float32Array.from(corners.flat()),
        Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1),
        isTurned ? [0, 2, 1] : [0, 1, 2],
      );
      // Not in the color of panes, which light up at night.
      this.#joiner.add(surface, R.slate, 0.12 + 0.12 * draw());
    }
  }

  /** A room, not a hole: a dim warm wall that the daylight reaches on one side, and a shelf with jars. */
  #room(): void {
    const { x, y, w, h } = this.#at;
    const draw = this.#draw;
    const lit = draw() < 0.5 ? -1 : 1;
    const wall = toned(planeOf(w, h, 16, 16), (p) => {
      const u = (p[0] / w) * lit;
      const v = p[1] / h;
      const lamp = ((u - 0.02) / 0.2) ** 2;
      return (
        0.02 +
        0.19 * smooth(-0.5, 0.35, u - v * 0.35) * smooth(-0.62, 0.05, v) -
        0.1 * smooth(0.2, 0.5, v) -
        0.07 * smooth(-0.3, -0.5, u) +
        0.13 * Math.exp(-lamp - ((v - 0.14) / 0.16) ** 2)
      );
    });
    this.#inside(wall.shifted(x, y + h / 2, 0.035), R.room, 0);
    const table = planeOf(w, h * 0.2).shifted(x, y + h * 0.1, 0.0365);
    this.#inside(table, R.timber, 0.02);
    const edge = planeOf(w, 0.025).shifted(x, y + h * 0.2, 0.037);
    this.#inside(edge, R.timber, 0.28);
    const jug = discOf(0.075, 14)
      .scaled(1, 1.25, 1)
      .shifted(x - lit * w * 0.17, y + h * 0.2 + 0.09, 0.038);
    this.#inside(jug, R.slate, 0.3);
    const flame = discOf(0.05, 12)
      .scaled(1, 1.5, 1)
      .shifted(x + lit * w * 0.2, y + h * 0.2 + 0.12, 0.0385);
    this.#inside(flame, R.lamp, 0);
    const [sx, sy] = [x + lit * w * 0.12, y + h * 0.6];
    this.#inside(
      planeOf(w * 0.46, 0.03).shifted(sx, sy, 0.038),
      R.timber,
      0.36,
    );
    for (let i = 0; i < 5; i++) {
      const jw = 0.045 + 0.03 * draw();
      const jh = 0.08 + 0.09 * draw();
      const jar = planeOf(jw, jh).shifted(
        sx + ((i + 0.5) / 5 - 0.5) * w * 0.42,
        sy + 0.015 + jh / 2,
        0.039,
      );
      const row = oneOf([R.clay, R.stone, R.moss, R.ochre], draw);
      this.#inside(jar, row, 0.16 + 0.14 * draw());
    }
  }

  #curtains(): void {
    const { x, y, w } = this.#at;
    const hy = this.#hy;
    const isOpen = this.#how.kind === "open";
    const rows = { open: this.#site.like.curtain, lattice: R.slate };
    const row = rows[this.#how.kind as keyof typeof rows] ?? R.cream;
    for (const s of SIDES) {
      if (this.#state === "dull" && this.#draw() < 0.5) continue;
      const folded = toned(planeOf(w * 0.2, hy * 0.96, 12, 6), (p) => {
        const u = (p[0] / (w * 0.2)) * -s;
        return (
          0.07 * Math.sin(u * 17 + s) +
          (isOpen ? 0.3 : 0.12) * smooth(0.3, 0.5, u) -
          0.06 * smooth(0.1, -0.5, u)
        );
      });
      const gathered = reshaped(folded, ([px, py, pz]) => {
        const wide = px * (0.7 + 0.55 * Math.abs(py / hy));
        const swing = s * 0.05 * w * smooth(0, 0.5, py / hy) * -1;
        return [wide + swing, py, pz];
      });
      const draped = isOpen
        ? gathered.withFlex(([, py]) => {
            const down = clamp(0.5 - py / (hy * 0.96));
            return down < 0.05 ? 0 : 0.18 * down ** 1.4;
          })
        : gathered;
      this.#joiner.add(
        draped.shifted(x + s * w * 0.38, y + hy * 0.5, 0.04),
        row,
        isOpen ? -0.2 : -0.16,
      );
    }
  }

  /** Soft patches of sky and trees in the glass. */
  #reflections(): void {
    const { x, y, w, h } = this.#at;
    const draw = this.#draw;
    const n = outOf(this.#frame);
    for (let i = 0; i < 4; i++) {
      const u = draw() - 0.5;
      const v = 0.15 + 0.8 * draw();
      const s = Math.min(w, h) * (0.2 + 0.14 * draw());
      const isHigh = v + u * 0.4 > 0.5;
      this.#site.paint.bags.stains.add({
        p: this.#joiner.at(
          x + u * w * 0.55,
          y + this.#hy * lerp(0.2, 0.84, v),
          0.05,
        ),
        n,
        dir: this.#joiner.way(0.6, 1, 0),
        w: s * 1.2,
        h: s * 0.7,
        mark: MARK.puff,
        row: isHigh ? R.glassHigh : R.glassLow,
        tone: (isHigh ? -0.3 : -0.16) + 0.16 * this.#dusk + 0.06 * draw(),
        face: 0,
        seed: draw(),
      });
    }
  }

  /** How thick its frame is. */
  get #thick(): number {
    return this.#how.isSmall ? 0.06 : 0.085;
  }

  /** The frame round it, with its sill and its head. */
  #surround(): void {
    const { x, y, w, h } = this.#at;
    const { kind } = this.#how;
    const [row, dull, b, hy] = [this.#row, this.#dull, this.#thick, this.#hy];
    const isStone = this.#site.t.coat === "stone";
    const joiner = this.#joiner;
    if (kind === "round") {
      this.#ring(y + h / 2, ROUND, 20);
      return;
    }
    const sill = isStone ? R.stone : row;
    joiner.box([x, y - 0.05, 0.1], [w + 0.3, 0.09, 0.24], sill, 0.03 + dull);
    for (const s of SIDES) {
      const jamb: Vec3 = [x + s * (w / 2 + b / 2), y + hy / 2, 0.06];
      joiner.box(jamb, [b, hy, 0.13], row, dull);
    }
    if (kind === "arch") this.#ring(y + hy, Math.PI, 14);
    else if (isStone) {
      joiner.box(
        [x, y + h + 0.11, 0.03],
        [w + 0.42, 0.22, 0.12],
        R.stone,
        0.06,
      );
    } else {
      const head: Vec3 = [w + 0.24, b * 1.2, 0.16];
      joiner.box([x, y + h + b / 2, 0.07], head, row, 0.03 + dull);
    }
  }

  /** A round frame in `n` short pieces, as far round as `turn`. */
  #ring(cy: number, turn: number, n: number): void {
    const { x, w } = this.#at;
    const b = this.#thick;
    const d = w / 2 + b / 2;
    const at = (a: number): Vec3 => [
      x + Math.cos(a) * d,
      cy + Math.sin(a) * d,
      0.06,
    ];
    for (let i = 0; i < n; i++) {
      this.#joiner.bar(
        at(lerp(0, turn, i / n)),
        at(lerp(0, turn, (i + 1.12) / n)),
        b * 1.15,
        this.#row,
        0.03 + this.#dull,
        0.13,
      );
    }
  }

  /** A glazing bar. A broken window has lost some, and others hang askew. */
  #bar(cx: number, cy: number, w: number, h: number, z = 0.06): void {
    const draw = this.#draw;
    if (this.#isBroken && draw() < 0.55) return;
    const roll = this.#isBroken ? wobble(draw, 0.12) : 0;
    const tone = -0.02 + this.#dull;
    this.#joiner.box([cx, cy, z], [w, h, 0.04], this.#row, tone, roll);
  }

  #panes(): void {
    const { x, y, w, h } = this.#at;
    const { kind } = this.#how;
    if (this.#state === "boarded") this.#boards();
    else if (kind === "lattice") this.#leads();
    else if (kind === "awning") this.#awning();
    else if (kind === "open") for (const s of SIDES) this.#sash(s);
    else if (kind === "round") {
      this.#bar(x, y + h / 2, 0.032, h);
      this.#bar(x, y + h / 2, w, 0.03);
    } else this.#muntins();
  }

  #boards(): void {
    const { x, y, w, h } = this.#at;
    const draw = this.#draw;
    const n = Math.max(3, Math.round(h / 0.3));
    for (let i = 0; i < n; i++) {
      if (draw() >= 0.85) continue;
      const at: Vec3 = [x + wobble(draw, 0.08), y + h * ((i + 0.5) / n), 0.12];
      const size: Vec3 = [w + 0.22 + 0.1 * draw(), 0.16 + 0.05 * draw(), 0.03];
      const row = oneOf([R.timber, R.timber, R.bark], draw);
      const tone = -0.02 + wobble(draw, 0.14);
      this.#joiner.box(at, size, row, tone, wobble(draw, 0.16));
    }
  }

  /** Leaded diamonds, a few of them lost in the dark, under a pale transom. */
  #leads(): void {
    const { x, y, w, h } = this.#at;
    const draw = this.#draw;
    const high = h * 0.68;
    this.#bar(x, y + high, w, 0.06, 0.07);
    this.#bar(x, y + high / 2, 0.05, high, 0.07);
    const step = this.#how.isSmall ? 0.17 : 0.24;
    const missing = this.#isBroken ? 0.7 : 0.16;
    for (const s of SIDES) {
      for (let c = -w - h; c < w + h; c += step) {
        const [a, b] = this.#lead(s, c);
        if (a === undefined || b === undefined) continue;
        for (let i = 0; i < 4; i++) {
          if (draw() <= missing) continue;
          const [from, to] = [mix(a, b, i / 4), mix(a, b, (i + 1) / 4)];
          this.#joiner.bar(from, to, 0.012, R.slate, 0.02 + 0.2 * draw(), 0.01);
        }
      }
    }
  }

  /** Where the slanting line `c` meets the frame. */
  #lead(s: Side, c: number): Vec3[] {
    const { x, y, w, h } = this.#at;
    const k = 1.5;
    const out: Vec3[] = [];
    for (const px of [-w / 2, w / 2]) {
      if (Math.abs(s * k * px + c) > h / 2) continue;
      out.push([x + px, y + h / 2 + s * k * px + c, 0.045]);
    }
    for (const py of [-h / 2, h / 2]) {
      if (Math.abs((py - c) / (s * k)) >= w / 2) continue;
      out.push([x + (py - c) / (s * k), y + h / 2 + py, 0.045]);
    }
    return out;
  }

  /** A sash hinged at its head, that holds a piece of the sky. */
  #awning(): void {
    const { x, y, w, h } = this.#at;
    const row = this.#row;
    const tilt = new Matrix4().makeRotationX(-1.12).setPosition(x, y + h, 0.12);
    const joiner = this.#site.joiner(within(this.#frame, tilt));
    const long = h * 0.72;
    joiner.add(planeOf(w, long).shifted(0, -long / 2, 0), R.sky, -0.05);
    for (let i = 0; i <= 4; i++) {
      const at: Vec3 = [((i / 4) * 2 - 1) * (w / 2), -long / 2, 0];
      joiner.box(at, [i % 4 > 0 ? 0.028 : 0.055, long, 0.05], row, 0.05);
    }
    for (const e of [0, 0.5, 1]) {
      const thick = e === 0.5 ? 0.028 : 0.055;
      joiner.box([0, -long * e, 0], [w + 0.05, thick, 0.05], row, 0.05);
    }
  }

  /** One sash, swung out. */
  #sash(s: Side): void {
    const { x, y, w, h } = this.#at;
    const row = this.#row;
    const hinge = frameAt(x + s * (w / 2 + this.#thick), y, 0.09, -s * 0.35);
    const joiner = this.#site.joiner(within(this.#frame, hinge));
    const wide = w * 0.5;
    const half = (s * wide) / 2;
    joiner.add(planeOf(wide, h).shifted(half, h / 2, 0), R.sky, -0.24);
    for (const e of [0, 1]) {
      joiner.box([s * wide * e, h / 2, 0], [0.06, h, 0.05], row, 0.05);
    }
    for (const e of [0, 0.34, 0.67, 1]) {
      const thick = e % 1 > 0 ? 0.028 : 0.06;
      joiner.box([half, h * e, 0], [wide, thick, 0.05], row, 0.05);
    }
    joiner.box([half, h / 2, 0], [0.028, h, 0.04], row, 0.05);
  }

  #muntins(): void {
    const { x, y, w } = this.#at;
    const { kind, nx, ny } = this.#how;
    const hy = this.#hy;
    for (let i = 1; i < nx; i++) {
      this.#bar(x - w / 2 + (w * i) / nx, y + hy / 2, 0.032, hy);
    }
    for (let i = 1; i < ny; i++) this.#bar(x, y + (hy * i) / ny, w, 0.028);
    if (kind !== "arch") return;
    this.#bar(x, y + hy, w, 0.03);
    for (let i = 1; i < nx; i++) {
      const px = -w / 2 + (w * i) / nx;
      const high = Math.sqrt((w / 2) ** 2 - px * px);
      this.#bar(x + px, y + hy + high / 2, 0.032, high);
    }
  }

  /** Shutters lose a hinge, and then the wall. */
  #shutters(row: number): void {
    const { x, y, w, h } = this.#at;
    const { worn } = this.#site.care;
    const draw = this.#draw;
    const dull = 0.4 * this.#dull;
    // Logs bulge farther out than any other wall, and would swallow them.
    const out = this.#wall?.coat === "logs" ? 0.1 : 0;
    for (const s of SIDES) {
      const isHanging = worn > 0.4 && draw() < worn * 0.8;
      const sx = x + s * (w * 0.76 + this.#thick);
      if (isHanging && draw() < 0.4) continue;
      const hung = (): Matrix4 =>
        within(
          this.#frame,
          new Matrix4()
            .makeRotationZ(s * (0.1 + 0.2 * draw()))
            .setPosition(sx - s * w * 0.2, y + h, 0),
          frameAt(s * w * 0.2 - sx, -y - h, 0, 0),
        );
      const joiner = this.#site.joiner(isHanging ? hung() : this.#frame);
      joiner.box(
        [sx, y + h / 2, 0.07 + out],
        [w * 0.46, h * 1.02, 0.05],
        row,
        dull,
      );
      for (let k = 0; k < 7; k++) {
        const at: Vec3 = [sx, y + h * (0.1 + (0.8 * k) / 6), 0.1 + out];
        joiner.box(at, [w * 0.36, 0.025, 0.02], row, 0.08 + dull);
      }
    }
  }
}

/** A box of flowers under a sill, heaped and spilling. */
function flowerBox(
  { uses, like }: Site,
  joiner: Joiner,
  [x, y, z]: Vec3,
  w: number,
  draw: Draw,
): void {
  joiner.box([x, y, z], [w, 0.17, 0.22], R.timber, 0.05);
  const row = oneOf([like.flower, like.flower, R.coral, R.rose], draw);
  const n = Math.max(2, Math.round(w * 5));
  const turn = oriented(joiner.way(1, 0, 0), outOf(joiner.frame));
  for (let i = 0; i < n; i++) {
    const a = i / (n - 1) - 0.5;
    const swell = 0.6 + 0.6 * Math.abs(Math.sin(a * 9 + x * 5));
    const at = (): Vec3 =>
      joiner.at(x + a * (w - 0.24) + wobble(draw, 0.04), y, z);
    const common = { turn, size: 0.85 + 0.2 * swell, mark: 1, tone: 0 };
    uses.add("box", draw, { ...common, p: at(), row: R.leaf });
    uses.add("boxed", draw, {
      ...common,
      p: at(),
      full: 0.95,
      row,
      into: R.daisy,
      share: 0.2,
    });
  }
}

/** Builds a window into a frame. In a wall it takes its room there. */
export function glaze(
  site: Site,
  frame: Matrix4,
  at: Opening,
  asked: Glazed,
  state: State,
  wall?: Wall,
): void {
  const { x, y, w, h } = at;
  const how = { ...GLAZED, ...asked };
  const { kind } = how;
  if (state === "hole") {
    if (wall === undefined) return;
    const isArched = kind === "arch" || kind === "round";
    const cut = { x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, isArched };
    const room = { x, y: y - 0.06, w, h: h + 0.1 };
    site.holes.push({ ...room, wall, cut, isDoor: false, hasOpenSash: false });
    return;
  }
  const isWreck = state === "broken" || state === "boarded";
  const hasBox = new Window(site, frame, at, how, state, wall).build();
  if (wall === undefined) return;
  site.holes.push({
    wall,
    x,
    y: y - (hasBox ? 0.28 : 0.1),
    w: how.isSnug ? w : breadthOf(w, how) + 0.1,
    h: h + (hasBox ? 0.42 : 0.22),
    isDoor: false,
    sill: w + 0.34,
    hasOpenSash: kind === "open" && !isWreck,
  });
}
