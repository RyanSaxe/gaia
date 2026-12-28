// The easel in the world, as it is drawn: the last frame of the world behind it, its
// wood, what hangs on it, and the small picture in the grass. It keeps no idea of what
// is open: `owner.ts` tells it what to show.

import { Program, type Values } from "@gaia/draw";
import { clamp } from "@gaia/numbers";
import {
  AHEAD,
  type Furniture,
  type Ground,
  type Hung,
  LEVEL,
  MAPS,
  type Plank,
  type Spot,
  WOOD,
  fit,
  furniture,
} from "../furniture.ts";
import type { Lettering } from "../letterer.ts";
import type { Seen } from "../map/eye.ts";
import type { MapEasel } from "../map/page.ts";
import type { HourLight, OwnEasel, StandOptions } from "../owner.ts";
import type { Easel, Opening, Picture } from "../piece.ts";
import { FEET, FIGURE_FORM, figure } from "./figure.ts";
import { AT_EASEL, type Blade, bladeCorners, grassAt } from "./grass.ts";
import { darknessOf, flameOf, lampLight, lanternOf, nearLamp } from "./lamp.ts";
import { ChipPicture, KeptFrame } from "./pictures.ts";
import {
  PER_CORNER,
  type Screen,
  flatCorners,
  onScreen,
  pixelsOf,
  plankCorners,
} from "./screen.ts";
import {
  type Shadow,
  frameOf,
  smallGrass,
  smallShadows,
  stakesOf,
} from "./small.ts";
import { GRASS, LEANING, MOST_FEET, PAPER, SHEET, WOODEN } from "./text.ts";

type Gl = WebGL2RenderingContext;
/** A box on the picture from 0 to 1: its left and top, its width and height. */
type Box = readonly [number, number, number, number];

const NOTHING: Values = {};
const NOWHERE: Box = [-9, -9, 1, 1];
/** A bare canvas. */
const BARE = [238, 230, 214, 255] as const;
const USUAL_FORM = MAPS.wide;
/** The largest a small picture is kept, in pixels across. */
const SMALL = 800;
/** The least height of the figure on the map, and how much larger than a person it is. */
const TALL = { least: 0.052, meters: 3.2 } as const;
/** The grass at the leg behind is farther off than this. The small picture may stand before it. */
const REAR = 0.2;
/** Grounded upward rise in meters when the easel opens from the meadow grass. */
const RISE_METERS = 0.055;
/** Milliseconds for aspect-ratio glide and texture cross-dissolve when switching pieces while open. */
const SWITCH_FORM_MS = 190;
const SWITCH_MIX_MS = 160;

const easeOutCubic = (t: number): number => 1 - (1 - clamp(t, 0, 1)) ** 3;
const easeOutQuad = (t: number): number => 1 - (1 - clamp(t, 0, 1)) ** 2;
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Per-frame motion state passed cleanly to shaders without rebuilding vertex buffers. */
interface Motion {
  readonly eased: number;
  readonly shiftY: number;
  readonly easelAlpha: number;
  readonly grassAlpha: number;
  readonly contentAlpha: number;
  readonly mixShare: number;
  readonly risePx: number;
}

/** The light of the hour, and that light near the lantern. */
interface Lights {
  readonly hour: HourLight;
  readonly near: HourLight;
}
/** What is drawn at one place of the easel. */
interface Leans {
  readonly picture: ChipPicture;
  readonly glow: ChipPicture;
  readonly form: number;
}

/** The lantern for a layer over the canvas, in real pixels from the upper left. */
export interface LanternPicture {
  readonly canvas: HTMLCanvasElement;
  readonly x: number;
  readonly y: number;
}

export interface EaselOrder {
  readonly gl: Gl;
  /** The upright angle of the lens in radians. */
  readonly lens: () => number;
  /** A sheet of paper that is nailed to a leg where there is room. */
  readonly note?: ImageBitmap;
}

const strip = (from: Spot, to: Spot, grain: number): Plank => ({
  from,
  to,
  half: 0.008,
  grain,
  stands: false,
});

/** Thin wood inside the frame, so that the picture lies recessed in it and not pasted on it. */
function edgesOf({ x, half, top, bottom }: Hung): Plank[] {
  const lip = 0.006;
  const out = half + 0.012;
  const across = (y: number, grain: number): Plank =>
    strip([x - out, y, 0], [x + out, y, 0], grain);
  const upright = (at: number, grain: number): Plank =>
    strip([at, bottom - 0.012, 0], [at, top + 0.012, 0], grain);
  return [
    across(bottom - lip, 9.7),
    upright(x - half - lip, 8.3),
    upright(x + half + lip, 9.4),
    across(top + lip, 10.5),
  ];
}

/** A worn wooden felt eraser and a resting piece of natural chalk tucked quietly on the easel's ledge. */
function chalkTrayOf({ x, half, bottom }: Hung): Plank[] {
  const topOfLedge = bottom - WOOD.frame + 0.002;
  const span = Math.min(half * 0.72, 0.56);
  const eraserFrom = x + span - 0.14;
  const chalkFrom = x + span - 0.27;
  return [
    {
      from: [eraserFrom, topOfLedge + 0.003, -0.056],
      to: [eraserFrom + 0.075, topOfLedge + 0.0025, -0.056],
      half: 0.0095,
      grain: 54,
      stands: false,
    },
    {
      from: [chalkFrom, topOfLedge - 0.002, -0.057],
      to: [chalkFrom + 0.052, topOfLedge - 0.001, -0.057],
      half: 0.0046,
      grain: 48,
      stands: false,
    },
  ];
}

export class WoodenEasel implements OwnEasel, MapEasel {
  readonly #gl: Gl;
  readonly #lens: () => number;
  readonly #sheet: Program;
  readonly #wood: Program;
  readonly #grass: Program;
  readonly #leaning: Program;
  readonly #paper: Program;
  readonly #none: WebGLVertexArrayObject;
  readonly #corners: WebGLVertexArrayObject;
  readonly #buffer: WebGLBuffer;
  readonly #kept: KeptFrame;
  #picture: ChipPicture;
  #prevPicture: ChipPicture;
  readonly #glow: ChipPicture;
  readonly #name: ChipPicture;
  readonly #figure: ChipPicture;
  readonly #trail: ChipPicture;
  readonly #note:
    | { readonly picture: ChipPicture; readonly form: number }
    | undefined;
  /** Small pictures of what leaned there before, by the large ones. */
  readonly #shrunk = new WeakMap<Picture, OffscreenCanvas>();

  #isStale = true;
  #hasHung = false;
  #isCalm = false;
  /** Real pixels for one of the page. */
  #ratio = 1;
  #screen: Screen = { width: 1, height: 1, lens: 1 };
  #ground: Ground = LEVEL;
  #form = USUAL_FORM;
  #fromForm = USUAL_FORM;
  #targetForm = USUAL_FORM;
  #formT = 1;
  #mixT = 1;
  #furniture: Furniture;
  #blades: readonly Blade[] = [];
  #small: Leans | undefined;
  #smallBlades: readonly Blade[] = [];
  #shadows: readonly Shadow[] = [];
  #focused = 0;
  #strongest = 0;
  #nameAt: Box = NOWHERE;
  #figureAt: Box = NOWHERE;
  #lanternOverlay:
    | {
        readonly key: string;
        readonly element: HTMLCanvasElement;
        readonly xOffset: number;
        readonly yOffset: number;
      }
    | undefined;

  constructor({ gl, lens, note }: EaselOrder) {
    this.#gl = gl;
    this.#lens = lens;
    this.#sheet = new Program(gl, SHEET);
    this.#wood = new Program(gl, WOODEN);
    this.#grass = new Program(gl, GRASS);
    this.#leaning = new Program(gl, LEANING);
    this.#paper = new Program(gl, PAPER);
    this.#kept = new KeptFrame(gl);
    this.#picture = new ChipPicture(gl);
    this.#picture.clear(BARE);
    this.#prevPicture = new ChipPicture(gl);
    this.#prevPicture.clear(BARE);
    this.#glow = new ChipPicture(gl);
    this.#name = new ChipPicture(gl);
    this.#figure = new ChipPicture(gl);
    this.#trail = new ChipPicture(gl);
    if (note !== undefined) {
      const picture = new ChipPicture(gl);
      picture.put(note);
      this.#note = { picture, form: note.width / note.height };
    }
    this.#none = gl.createVertexArray();
    this.#corners = gl.createVertexArray();
    this.#buffer = gl.createBuffer();
    gl.bindVertexArray(this.#corners);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, PER_CORNER * 4, i * 16);
    }
    gl.bindVertexArray(null);
    this.#furniture = this.#measure();
  }

  /** All it draws with, to be prepared before it is used. */
  get programs(): readonly Program[] {
    return [this.#sheet, this.#wood, this.#grass, this.#leaning, this.#paper];
  }

  get isStale(): boolean {
    return this.#isStale || this.#formT < 1 || this.#mixT < 1;
  }

  get board(): Easel["board"] {
    const { board, frame } = this.#furniture.room;
    const form = board.width / board.height;
    return { form, small: Math.max(form, MAPS.tall), frame };
  }

  size(form: number): { width: number; height: number } {
    const { width, height } = fit(this.#furniture.room.board, form);
    return {
      width: Math.round(width * this.#ratio),
      height: Math.round(height * this.#ratio),
    };
  }

  /** The opening in real pixels, from the lower left as the chip counts. */
  #hole(): readonly [number, number, number, number] {
    const { x, half, top, bottom } = this.#furniture.hung;
    const [left, low] = this.#pixels([x - half, bottom, 0]);
    const [right, high] = this.#pixels([x + half, top, 0]);
    return [left, low, right, high];
  }
  #pixels(spot: Spot): readonly [number, number] {
    const { width, height } = this.#screen;
    const [x, y] = onScreen(spot, this.#screen);
    return [((x + 1) * width) / 2, ((y + 1) * height) / 2];
  }

  /** The resting opening for the destination piece, in real pixels from the lower left. */
  #targetHole(): readonly [number, number, number, number] {
    const { height } = this.#screen;
    const {
      x,
      y,
      width: wide,
      height: tall,
    } = fit(this.#furniture.room.board, this.#targetForm);
    const r = this.#ratio;
    return [x * r, height - (y + tall) * r, (x + wide) * r, height - y * r];
  }

  opening(): Opening {
    const { width, height } = this.#screen;
    const [left, low, right, high] = this.#targetHole();
    return {
      left: left / width,
      right: right / width,
      top: 1 - high / height,
      bottom: 1 - low / height,
    };
  }

  besideOpening(): Opening | undefined {
    const { small } = this.#furniture;
    if (this.#small === undefined || small === undefined) return undefined;
    const spots = small.corners.map((corner) => onScreen(corner, this.#screen));
    const across = spots.map(([x]) => (x + 1) / 2);
    const down = spots.map(([, y]) => (1 - y) / 2);
    return {
      left: Math.min(...across),
      right: Math.max(...across),
      top: Math.min(...down),
      bottom: Math.max(...down),
    };
  }

  #measure(): Furniture {
    const { width, height } = this.#gl.canvas;
    this.#screen = { width, height, lens: Math.tan(this.#lens() / 2) };
    this.#ratio = width / innerWidth;
    return this.#arrange();
  }

  /** Puts everything where it belongs in this window with these pictures. */
  #arrange(): Furniture {
    const { width, height, lens } = this.#screen;
    const ratio = this.#ratio;
    const all = furniture({
      window: { width: width / ratio, height: height / ratio, lens },
      ground: this.#ground,
      form: this.#form,
      ...(this.#small && { small: this.#small.form }),
      ...(this.#note && { note: this.#note.form }),
    });
    this.#furniture = all;
    this.#blades = grassAt(all.feet, AT_EASEL);
    this.#smallBlades = all.small ? smallGrass(all.small) : [];
    this.#shadows = [
      ...all.feet.map((foot) => ({ ...foot, wide: 0.075 })),
      ...(all.small ? smallShadows(all.small) : []),
    ];
    this.#isStale = true;
    return all;
  }

  keep(ground: Ground): void {
    this.#ground = ground;
    this.#measure();
    this.#kept.take(this.#screen.width, this.#screen.height);
  }

  /** Whatever was laid over the last picture goes with it. */
  hang(picture: Picture): void {
    this.#clearOverlays();
    const nextForm = picture.width / picture.height;
    const shouldTransition = this.#hasHung && !this.#isCalm;
    this.#targetForm = nextForm;
    if (shouldTransition) {
      [this.#picture, this.#prevPicture] = [this.#prevPicture, this.#picture];
      this.#mixT = 0;
      if (Math.abs(nextForm - this.#form) > 0.002) {
        this.#fromForm = this.#form;
        this.#formT = 0;
      } else {
        this.#form = nextForm;
        this.#fromForm = nextForm;
        this.#formT = 1;
      }
    } else {
      this.#form = nextForm;
      this.#fromForm = nextForm;
      this.#formT = 1;
      this.#mixT = 1;
    }
    this.#hasHung = true;
    this.#arrange();
    const own = this.size(nextForm);
    this.#picture.put(picture, {
      isExact:
        Math.abs(own.width - picture.width) < 2 &&
        Math.abs(own.height - picture.height) < 2,
    });
  }

  #clearOverlays(): void {
    this.#nameAt = NOWHERE;
    this.#figureAt = NOWHERE;
    this.#strongest = 0;
    this.#glow.clear();
    this.#trail.clear();
    this.#isStale = true;
  }

  trail(picture?: OffscreenCanvas): void {
    this.#isStale = true;
    if (picture === undefined) this.#trail.clear();
    else this.#trail.put(picture, { covers: true });
  }

  glow(light: OffscreenCanvas, strongest: number): void {
    this.#glow.put(light, { covers: true });
    this.#strongest = strongest;
    this.#isStale = true;
  }

  note(name?: Lettering, x = 0, y = 0): void {
    this.#isStale = true;
    if (name === undefined) {
      this.#nameAt = NOWHERE;
      return;
    }
    const [left, low, right, high] = this.#targetHole();
    const [width, height] = [right - left, high - low];
    const { canvas } = name;
    this.#name.put(canvas, { covers: true });
    this.#nameAt = [
      x - name.x / width,
      y - name.y / height,
      canvas.width / width,
      canvas.height / height,
    ];
  }

  figure({ u, v, meter }: Seen, turn: number): void {
    this.#isStale = true;
    const isInside = u >= 0.01 && u <= 0.99 && v >= 0.02 && v <= 0.99;
    if (!isInside) {
      this.#figureAt = NOWHERE;
      return;
    }
    const [left, low, right, high] = this.#targetHole();
    const tall = Math.max(TALL.least, TALL.meters * meter);
    const wide = (tall * FIGURE_FORM * (high - low)) / (right - left);
    this.#figure.put(figure(turn), { covers: true });
    this.#figureAt = [u - wide / 2, v - tall * FEET, wide, tall];
  }

  beside(picture?: Picture): void {
    if (this.#small) {
      this.#small.picture.drop();
      this.#small.glow.drop();
      this.#small = undefined;
    }
    if (picture) {
      const own = new ChipPicture(this.#gl);
      own.put(this.#shrink(picture));
      this.#small = {
        picture: own,
        glow: new ChipPicture(this.#gl),
        form: picture.width / picture.height,
      };
    }
    this.#arrange();
  }

  /** A picture that is much larger than it will be seen is made small once, and well. */
  #shrink(picture: Picture): Picture {
    const form = picture.width / picture.height;
    if (picture.width <= this.size(form).width) return picture;
    const had = this.#shrunk.get(picture);
    if (had !== undefined) return had;
    const width = Math.min(picture.width, SMALL);
    const canvas = new OffscreenCanvas(width, Math.round(width / form));
    const c = canvas.getContext("2d");
    if (c === null) throw new Error("A canvas gave nothing to paint on.");
    c.imageSmoothingQuality = "high";
    c.drawImage(picture, 0, 0, canvas.width, canvas.height);
    this.#shrunk.set(picture, canvas);
    return canvas;
  }

  besideGlow(light: OffscreenCanvas): void {
    if (!this.#small) return;
    this.#small.glow.put(light, { isExact: true });
    this.#isStale = true;
  }

  focus(share: number): void {
    if (share === this.#focused) return;
    this.#focused = share;
    this.#isStale = true;
  }

  /** Captures the current WebGL easel frame into a lightweight 2D canvas for closing dissolve. */
  snapshot(): HTMLCanvasElement | undefined {
    if (!this.#hasHung || typeof document === "undefined") return undefined;
    const source = this.#gl.canvas;
    if (source.width === 0 || source.height === 0) return undefined;
    const canvas = document.createElement("canvas");
    canvas.width = source.width;
    canvas.height = source.height;
    const ctx = canvas.getContext("2d");
    if (ctx === null) return undefined;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  rest(): void {
    this.#dropLanternOverlay();
    this.#hasHung = false;
    this.#formT = 1;
    this.#mixT = 1;
    this.beside();
    this.#clearOverlays();
    this.#picture.clear(BARE);
    this.#prevPicture.clear(BARE);
    this.#kept.drop();
    this.#resetCssVars();
  }

  #resetCssVars(): void {
    if (typeof document === "undefined") return;
    const { style } = document.documentElement;
    style.setProperty("--easel-dy", "0px");
    style.setProperty("--easel-alpha", "1");
    style.setProperty("--board-alpha", "1");
    style.setProperty("--easel-will-change", "auto");
  }

  /** Does everything once, unseen, while something still covers the canvas: the first use of a program costs far more than every later one. */
  warm(picture: Picture): void {
    const tiny = new OffscreenCanvas(8, 4);
    tiny.getContext("2d");
    this.keep(LEVEL);
    this.hang(picture);
    this.glow(tiny, 0);
    this.beside(tiny);
    this.stand([1, 1, 1], 1);
    this.rest();
  }

  drop(): void {
    const gl = this.#gl;
    this.rest();
    for (const program of this.programs) program.drop();
    for (const picture of [
      this.#picture,
      this.#prevPicture,
      this.#glow,
      this.#name,
      this.#figure,
      this.#trail,
      this.#note?.picture,
    ]) {
      picture?.drop();
    }
    gl.deleteBuffer(this.#buffer);
    gl.deleteVertexArray(this.#corners);
    gl.deleteVertexArray(this.#none);
  }

  stand(light: HourLight, quiet: number, options: StandOptions = {}): void {
    const presence = options.presence ?? quiet;
    const isCalm = options.isCalm ?? false;
    const passed = options.passed ?? 0;
    this.#isCalm = isCalm;
    this.#advanceSwitch(passed, isCalm);
    const motion = this.#motionOf(presence, isCalm);
    const lights = { hour: light, near: nearLamp(light) };
    const night = darknessOf(light);
    this.#syncLanternOverlay(light, night);
    this.#begin();
    this.#drawSheet(light, motion);
    this.#drawBehind(lights, motion);
    this.#drawNote(lights.near, motion);
    const { hung, before } = this.#furniture;
    this.#drawWood(edgesOf(hung), lights.near, 0, motion);
    this.#drawWood(before, lights.near, 0, motion);
    this.#drawWood(chalkTrayOf(hung), lights.near, 0, motion);
    if (night > 0.05) this.#drawWood(lanternOf(hung), lights.near, 0, motion);
    this.#end();
    this.#isStale = false;
    this.#syncCssVars(lights.near, night, presence, motion);
  }

  #advanceSwitch(passed: number, isCalm: boolean): void {
    if (isCalm) {
      if (this.#formT < 1) {
        this.#formT = 1;
        this.#form = this.#targetForm;
        this.#arrange();
      }
      this.#mixT = 1;
      return;
    }
    if (this.#formT < 1 && passed > 0) {
      this.#formT = Math.min(1, this.#formT + passed / SWITCH_FORM_MS);
      const t = easeOutCubic(this.#formT);
      this.#form = this.#fromForm + (this.#targetForm - this.#fromForm) * t;
      this.#arrange();
    }
    if (this.#mixT < 1 && passed > 0) {
      this.#mixT = Math.min(1, this.#mixT + passed / SWITCH_MIX_MS);
    }
  }

  #motionOf(presence: number, isCalm: boolean): Motion {
    const eased = easeOutCubic(presence);
    const shiftMeters = isCalm ? 0 : (1 - eased) * RISE_METERS;
    const shiftY = -(shiftMeters / (AHEAD * this.#screen.lens));
    const ratio = this.#ratio || 1;
    const risePx = (-shiftY * this.#screen.height) / (2 * ratio);
    return {
      eased,
      shiftY,
      easelAlpha: smoothstep(0, 0.72, presence),
      grassAlpha: smoothstep(0.25, 1, presence),
      contentAlpha: smoothstep(0.18, 0.92, presence),
      mixShare: easeOutQuad(this.#mixT),
      risePx,
    };
  }

  #syncCssVars(
    near: HourLight,
    night: number,
    presence: number,
    motion: Motion,
  ): void {
    if (typeof document === "undefined") return;
    const { style } = document.documentElement;
    for (const [i, name] of (["r", "g", "b"] as const).entries()) {
      const part = near[i as 0 | 1 | 2].toFixed(3);
      style.setProperty(`--hour-${name}`, part);
    }
    style.setProperty("--night", night.toFixed(3));
    style.setProperty("--easel-dy", `${motion.risePx.toFixed(2)}px`);
    style.setProperty("--easel-alpha", motion.easelAlpha.toFixed(4));
    style.setProperty("--board-alpha", motion.contentAlpha.toFixed(4));
    style.setProperty(
      "--easel-will-change",
      presence < 1 ? "transform, opacity" : "auto",
    );
  }

  /** Composites the hanging night lantern above `.board-layer` (including `.board-behind`) using a cached cutout computed before `#drawSheet`. */
  #syncLanternOverlay(light: HourLight, night: number): void {
    if (night <= 0.05 || typeof document === "undefined") {
      this.#dropLanternOverlay();
      return;
    }
    const { hung } = this.#furniture;
    const { width, height } = this.#screen;
    const ratio = this.#ratio || 1;
    const key = `${width}x${height} ${night.toFixed(2)}`;
    const [anchorX, anchorY] = this.#pixels([hung.x, hung.top, -0.1]);
    if (this.#lanternOverlay?.key === key) {
      const { element, xOffset, yOffset } = this.#lanternOverlay;
      element.style.left = `${(anchorX + xOffset) / ratio}px`;
      element.style.top = `${(height - anchorY + yOffset) / ratio}px`;
      return;
    }
    this.#dropLanternOverlay();
    const cut = this.#cutLantern(light);
    if (cut === undefined) return;
    const { canvas, x, y } = cut;
    canvas.className = "easel-lantern";
    canvas.style.cssText = `position:fixed;left:${x / ratio}px;top:${y / ratio}px;width:${canvas.width / ratio}px;height:${canvas.height / ratio}px;z-index:20;pointer-events:none;transform:translate3d(0,var(--easel-dy,0px),0);opacity:var(--easel-alpha,1);`;
    document.body.append(canvas);
    this.#lanternOverlay = {
      key,
      element: canvas,
      xOffset: x - anchorX,
      yOffset: y - (height - anchorY),
    };
  }

  #dropLanternOverlay(): void {
    this.#lanternOverlay?.element.remove();
    this.#lanternOverlay = undefined;
  }

  #begin(): void {
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.#screen.width, this.#screen.height);
    for (const what of [gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST]) {
      gl.disable(what);
    }
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Leaves everything as whoever draws the world expects it. */
  #end(): void {
    const gl = this.#gl;
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.activeTexture(gl.TEXTURE0);
  }

  #drawSheet(light: HourLight, motion: Motion): void {
    const gl = this.#gl;
    const sheet = this.#sheet;
    const { width, height } = this.#screen;
    const [flameX, flameY] = this.#pixels(flameOf(this.#furniture.hung));
    sheet.use(NOTHING);
    const pictures = {
      kept: this.#kept,
      painting: this.#picture,
      prevPainting: this.#prevPicture,
      glow: this.#glow,
      note: this.#name,
      figure: this.#figure,
      trail: this.#trail,
    };
    for (const [name, { texture }] of Object.entries(pictures)) {
      sheet.bind(name, gl.TEXTURE_2D, texture);
    }
    const values = {
      hole: this.#hole(),
      noteAt: this.#nameAt,
      figureAt: this.#figureAt,
      size: [width, height],
      quiet: motion.eased,
      lit: this.#strongest,
      uShiftY: motion.shiftY,
      uAlpha: motion.easelAlpha,
      uMix: motion.mixShare,
      light,
      lamp: lampLight(light),
      lampAt: [flameX, flameY, height * 0.3],
      ...this.#feet(),
    };
    for (const [name, value] of Object.entries(values)) sheet.set(name, value);
    gl.bindVertexArray(this.#none);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Where shadows lie, in pixels, and which of them lie on water. */
  #feet(): { readonly feet: Float32Array; readonly wet: Float32Array } {
    const feet = new Float32Array(MOST_FEET * 4);
    const wet = new Float32Array(MOST_FEET);
    for (let i = 0; i < MOST_FEET; i++) {
      const shadow = this.#shadows[i];
      if (shadow === undefined) {
        feet.set([-1e6, -1e6, 1, 1], i * 4);
        continue;
      }
      const [x, y] = this.#pixels(shadow.at);
      const deep = Math.max(0.2, AHEAD + shadow.at[2]);
      const wide = pixelsOf(shadow.wide, deep, this.#screen);
      feet.set([x, y, wide, wide * 0.27], i * 4);
      wet[i] = shadow.isWet ? 1 : 0;
    }
    return { feet, wet };
  }

  /** Draws what stands behind the picture, on all sides of it. */
  #drawBehind(lights: Lights, motion: Motion): void {
    const gl = this.#gl;
    const { width, height } = this.#screen;
    const shiftPx = motion.shiftY * height * 0.5;
    const [holeLeft, holeLow, holeRight, holeHigh] = this.#hole();
    const left = clamp(Math.floor(holeLeft), 0, width);
    const low = clamp(Math.floor(holeLow + shiftPx), 0, height);
    const right = clamp(Math.ceil(holeRight), 0, width);
    const high = clamp(Math.ceil(holeHigh + shiftPx), 0, height);
    const rear = this.#blades.filter(({ root }) => root[2] > REAR);
    const front = this.#blades.filter(({ root }) => root[2] <= REAR);
    gl.enable(gl.SCISSOR_TEST);
    for (const [x, y, wide, tall] of [
      [0, 0, width, low],
      [0, high, width, height - high],
      [0, low, left, high - low],
      [right, low, width - right, high - low],
    ] as const) {
      if (wide <= 0 || tall <= 0) continue;
      gl.scissor(x, y, wide, tall);
      this.#drawWood(this.#furniture.behind, lights.near, 0, motion);
      this.#drawGrass(rear, lights.hour, motion.grassAlpha);
      this.#drawSmall(lights, motion);
      this.#drawGrass(front, lights.hour, motion.grassAlpha);
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  #drawSmall({ hour, near }: Lights, motion: Motion): void {
    const { small: place } = this.#furniture;
    const small = this.#small;
    if (small === undefined || place === undefined) return;
    const gl = this.#gl;
    this.#drawWood(stakesOf(place), near, 0, motion);
    const { corners } = place;
    this.#leaning.use(NOTHING);
    this.#leaning.bind("painting", gl.TEXTURE_2D, small.picture.texture);
    this.#leaning.bind("glow", gl.TEXTURE_2D, small.glow.texture);
    this.#leaning.set("light", near);
    this.#leaning.set("warm", this.#focused);
    this.#leaning.set("uShiftY", motion.shiftY);
    this.#leaning.set("uAlpha", motion.easelAlpha);
    this.#drawCorners(flatCorners(corners, this.#screen));
    this.#drawWood(frameOf(corners), near, this.#focused, motion);
    this.#drawGrass(this.#smallBlades, hour, motion.grassAlpha);
  }

  #drawNote(light: HourLight, motion: Motion): void {
    const { note: corners } = this.#furniture;
    if (corners === undefined || this.#note === undefined) return;
    const { picture } = this.#note;
    this.#paper.use(NOTHING);
    this.#paper.bind("painting", this.#gl.TEXTURE_2D, picture.texture);
    this.#paper.set("light", light);
    this.#paper.set("uShiftY", motion.shiftY);
    this.#paper.set("uAlpha", motion.easelAlpha);
    this.#drawCorners(flatCorners(corners, this.#screen));
  }

  #drawWood(
    planks: readonly Plank[],
    light: HourLight,
    warm = 0,
    motion?: Pick<Motion, "shiftY" | "easelAlpha">,
  ): void {
    this.#wood.use(NOTHING);
    this.#wood.set("light", light);
    this.#wood.set("warm", warm);
    this.#wood.set("uShiftY", motion?.shiftY ?? 0);
    this.#wood.set("uAlpha", motion?.easelAlpha ?? 1);
    this.#drawCorners(plankCorners(planks, this.#screen));
  }

  #drawGrass(blades: readonly Blade[], light: HourLight, alpha: number): void {
    this.#grass.use(NOTHING);
    this.#grass.bind("kept", this.#gl.TEXTURE_2D, this.#kept.texture);
    this.#grass.set("light", light);
    this.#grass.set("uShiftY", 0);
    this.#grass.set("uAlpha", alpha);
    this.#drawCorners(bladeCorners(blades, this.#screen));
  }

  #drawCorners(corners: Float32Array): void {
    if (corners.length === 0) return;
    const gl = this.#gl;
    gl.bindVertexArray(this.#corners);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, corners.length / PER_CORNER);
  }

  /** The lantern as a picture of its own, for whatever is laid over the canvas and hangs behind it. By day there is none. What the canvas showed is lost. */
  lantern(light: HourLight): LanternPicture | undefined {
    this.#dropLanternOverlay();
    return this.#cutLantern(light);
  }

  #cutLantern(light: HourLight): LanternPicture | undefined {
    if (darknessOf(light) <= 0.05) return undefined;
    const { hung } = this.#furniture;
    const { height } = this.#screen;
    const [fromX, fromY] = this.#pixels([
      hung.x - 0.036,
      hung.top - 0.048,
      -0.1,
    ]);
    const [toX, toY] = this.#pixels([hung.x + 0.036, hung.top + 0.092, -0.1]);
    const [x, y] = [Math.floor(fromX), Math.floor(fromY)];
    const wide = Math.ceil(toX) - x;
    const tall = Math.min(height, Math.ceil(toY)) - y;
    const before = (shade: number): Uint8Array =>
      this.#lanternBefore(shade, light, [x, y, wide, tall]);
    const canvas = cutOut(before(0), before(1), wide, tall);
    return { canvas, x, y: height - y - tall };
  }

  /** The lantern before one shade of gray, row after row from below. */
  #lanternBefore(shade: number, light: HourLight, box: Box): Uint8Array {
    const gl = this.#gl;
    const [, , wide, tall] = box;
    this.#begin();
    gl.clearColor(shade, shade, shade, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.#drawWood(lanternOf(this.#furniture.hung), nearLamp(light));
    const got = new Uint8Array(wide * tall * 4);
    gl.readPixels(...box, gl.RGBA, gl.UNSIGNED_BYTE, got);
    this.#end();
    return got;
  }
}

/** Once a thing is seen before black and before white, one knows how much of each pixel it covers. */
function cutOut(
  onBlack: Uint8Array,
  onWhite: Uint8Array,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d");
  if (c === null) throw new Error("A canvas gave nothing to paint on.");
  const picture = c.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    const row = height - 1 - Math.floor(i / width);
    const from = (row * width + (i % width)) * 4;
    const seen = (onWhite[from + 1] as number) - (onBlack[from + 1] as number);
    const covers = 255 - seen;
    picture.data[i * 4 + 3] = covers;
    if (covers === 0) continue;
    for (let k = 0; k < 3; k++) {
      picture.data[i * 4 + k] = ((onBlack[from + k] as number) * 255) / covers;
    }
  }
  c.putImageData(picture, 0, 0);
  return canvas;
}
