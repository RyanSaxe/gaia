// The painter's canvas on the chip: linen, and on it paint that has its thickness.

import type { Grid } from "../hand/raster.ts";
import type { Color } from "../hand/stroke.ts";
import type { Glow } from "../room/form.ts";
import { type Program, pictureAt, programsOf, targetOf } from "./glass.ts";
import { MOST, type Notes, ROWS, type Rows } from "./notes.ts";
import {
  ACROSS,
  BRISTLES,
  HUNG,
  LINEN,
  LIT,
  STROKE,
  WHOLE,
} from "./shaders.ts";

/** The places of the pictures. */
const AT = {
  paint: 0,
  thick: 1,
  before: 2,
  linen: 3,
  strokes: 4,
  points: 5,
  glow: 6,
} as const;
/** The canvas all brushes are measured for, in pixels, and the lowest one that still shows its hairs. */
const USUAL = 1984 * 1116;
const LEAST = 500;
/** So much sharper than its strokes a canvas may be at most. */
const SHARPEST = 1.1;
/** Lowest weave/lighting unit in output pixels so linen threads stay above the 2 px Nyquist limit. */
const LEAST_WEAVE = 0.75;
/** Of primed linen, before the warm tone. */
const GROUND: Color = [0.945, 0.93, 0.89];
/** How strongly the room's light colors bare linen. */
const TINTED = 0.55;
/** How much lighter or deeper a stroke may be that is laid once more. */
const ANEW = 0.06;
/** The light on a canvas that hangs in no room. */
const EVEN = 140;
const WHOLE_ROOM = { left: 0, top: 0, right: 1, bottom: 1 } as const;

/** Its size on the page, and the real pixels for one of the page's. */
export interface Size extends Grid {
  readonly density: number;
}
/** What a picture is painted on: bare linen, whatever hangs behind the canvas and shows until it is painted over, or what he painted there last. */
export type Onto = "linen" | "picture" | "painting";
export interface Stretch {
  /** The size of the canvas in the pixels that strokes are given in. */
  readonly canvas: Grid;
  readonly onto: Onto;
  /** The light of the room. */
  readonly tint: Color;
  readonly glow?: Glow;
}

interface Held extends Grid {
  readonly pictures: readonly WebGLTexture[];
  readonly target: WebGLFramebuffer;
}

export class Sheet {
  readonly #canvas: OffscreenCanvas;
  readonly #gl: WebGL2RenderingContext;
  readonly #linen: Program;
  readonly #brush: Program;
  readonly #lit: Program;
  #size: Size = { width: 1, height: 1, density: 1 };
  #held: Held | undefined;
  #stretch: Stretch | undefined;

  private constructor(
    canvas: OffscreenCanvas,
    gl: WebGL2RenderingContext,
    [linen, brush, lit]: [Program, Program, Program],
  ) {
    this.#canvas = canvas;
    this.#gl = gl;
    this.#linen = linen;
    this.#brush = brush;
    this.#lit = lit;
    for (const [unit, rows] of [
      [AT.strokes, ROWS.strokes],
      [AT.points, ROWS.points],
    ] as const) {
      pictureAt(gl, unit, gl.NEAREST, () =>
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, ACROSS, rows),
      );
    }
    pictureAt(gl, AT.glow, gl.LINEAR, () => this.#evenLight());
  }

  /** `lost` is told when the chip lets go of the canvas. */
  static async open(canvas: OffscreenCanvas, lost: () => void): Promise<Sheet> {
    canvas.addEventListener("webglcontextlost", lost);
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      powerPreference: "high-performance",
    });
    if (gl === null) throw new Error("The painter has no canvas.");
    if (gl.getExtension("EXT_color_buffer_float") === null) {
      gl.getExtension("EXT_color_buffer_half_float");
    }
    const programs = await programsOf(gl, [
      [WHOLE, LINEN],
      [STROKE, BRISTLES],
      [HUNG, LIT],
    ]);
    return new Sheet(canvas, gl, programs as [Program, Program, Program]);
  }

  set size(size: Size) {
    this.#size = size;
  }

  /** A fresh canvas, or the last one once more. */
  stretch(stretch: Stretch): void {
    const { canvas, onto, tint, glow } = stretch;
    const isKept = onto === "painting" && this.#held !== undefined;
    const { width, height } = isKept
      ? (this.#held as Held)
      : this.#sharp(canvas);
    const scale = width / canvas.width;
    const unit = Math.sqrt((canvas.height * canvas.width) / USUAL);
    const weaveUnit = Math.max(LEAST_WEAVE, unit * scale);
    const gl = this.#gl;
    this.#stretch = stretch;
    if (this.#held?.width !== width || this.#held.height !== height) {
      this.#held = this.#weave({ width, height }, weaveUnit);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#held.target);
    if (!isKept) {
      const ground = GROUND.map((v, i) => v * (tint[i] as number) ** TINTED);
      const linen = onto === "linen" ? [...ground, 1] : [0, 0, 0, 0];
      gl.clearBufferfv(gl.COLOR, 0, linen);
      gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
    }
    gl.activeTexture(gl.TEXTURE0 + AT.glow);
    if (glow === undefined) this.#evenLight();
    else {
      const { picture } = glow;
      const { RGBA8, RGBA, UNSIGNED_BYTE, TEXTURE_2D } = gl;
      gl.texImage2D(TEXTURE_2D, 0, RGBA8, RGBA, UNSIGNED_BYTE, picture);
    }
    this.#setUp({ width, height }, scale, unit);
  }
  /** As large as the canvas is on this screen, for the sharpest hairs. */
  #sharp(canvas: Grid): Grid {
    const high = this.#size.height * this.#size.density;
    const height = Math.round(
      Math.min(canvas.height * SHARPEST, Math.max(LEAST, high)),
    );
    const width = Math.round((height * canvas.width) / canvas.height);
    return { width, height };
  }
  #evenLight(): void {
    const { RGBA8, RGBA, UNSIGNED_BYTE, TEXTURE_2D } = this.#gl;
    const even = new Uint8Array([EVEN, EVEN, EVEN, 255]);
    this.#gl.texImage2D(
      ...([TEXTURE_2D, 0, RGBA8, 1, 1, 0, RGBA, UNSIGNED_BYTE, even] as const),
    );
  }
  #weave({ width, height }: Grid, unit: number): Held {
    const gl = this.#gl;
    if (this.#held !== undefined) {
      gl.deleteFramebuffer(this.#held.target);
      for (const picture of this.#held.pictures) gl.deleteTexture(picture);
    }
    const make = (
      place: number,
      format: number,
      filter: number,
    ): WebGLTexture =>
      pictureAt(gl, place, filter, () =>
        gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height),
      );
    const paint = make(AT.paint, gl.RGBA8, gl.LINEAR);
    const thick = make(AT.thick, gl.R16F, gl.LINEAR);
    const linen = make(AT.linen, gl.R8, gl.LINEAR);
    const before = make(AT.before, gl.R16F, gl.NEAREST);
    const woven = targetOf(gl, linen);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.BLEND);
    gl.useProgram(this.#linen.program);
    gl.uniform2f(this.#linen.at("Size"), width, height);
    gl.uniform1f(this.#linen.at("Unit"), unit);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteFramebuffer(woven);
    const target = targetOf(gl, paint, thick);
    return { width, height, pictures: [paint, thick, linen, before], target };
  }
  /** Values that stay the same as long as this canvas is stretched. */
  #setUp({ width, height }: Grid, scale: number, unit: number): void {
    const gl = this.#gl;
    const brush = this.#brush;
    gl.useProgram(brush.program);
    gl.uniform1i(brush.at("Strokes"), AT.strokes);
    gl.uniform1i(brush.at("Points"), AT.points);
    gl.uniform1i(brush.at("Weave"), AT.linen);
    gl.uniform1i(brush.at("Thick"), AT.before);
    gl.uniform1i(brush.at("Most"), MOST);
    gl.uniform2f(brush.at("Size"), width, height);
    gl.uniform1f(brush.at("Scale"), scale);
    gl.uniform1f(brush.at("Unit"), unit);
    const lit = this.#lit;
    gl.useProgram(lit.program);
    gl.uniform1i(lit.at("Paint"), AT.paint);
    gl.uniform1i(lit.at("Thick"), AT.thick);
    gl.uniform1i(lit.at("Weave"), AT.linen);
    gl.uniform1i(lit.at("Glow"), AT.glow);
    gl.uniform2f(lit.at("Texel"), 1 / width, 1 / height);
    gl.uniform1f(lit.at("Unit"), Math.max(LEAST_WEAVE, unit * scale));
  }

  /** The chip gets what was written down since. */
  take({ strokes, points }: Notes): void {
    this.#put(AT.strokes, strokes.take());
    this.#put(AT.points, points.take());
  }
  #put(unit: number, rows: Rows | undefined): void {
    if (rows === undefined) return;
    const gl = this.#gl;
    const { from, values } = rows;
    const high = values.length / 4 / ACROSS;
    const { TEXTURE_2D, RGBA, FLOAT } = gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texSubImage2D(TEXTURE_2D, 0, 0, from, ACROSS, high, RGBA, FLOAT, values);
  }

  /** Lays what the strokes from `first` to `end` do between two moments, and nothing else. `turn` says which time they are laid. */
  lay(
    [first, end]: readonly [number, number],
    from: number,
    to: number,
    turn = 0,
  ): void {
    if (this.#held === undefined || to <= from || end <= first) return;
    const { width, height, target } = this.#held;
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    // A brush feels how thick the paint was before it came.
    gl.readBuffer(gl.COLOR_ATTACHMENT1);
    gl.activeTexture(gl.TEXTURE0 + AT.before);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
    gl.viewport(0, 0, width, height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const brush = this.#brush;
    gl.useProgram(brush.program);
    gl.uniform1i(brush.at("First"), first % MOST);
    gl.uniform1f(brush.at("From"), from);
    gl.uniform1f(brush.at("To"), to);
    gl.uniform2f(brush.at("Again"), turn * 13.7, turn > 0 ? ANEW : 0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, end - first);
    gl.disable(gl.BLEND);
  }

  /** Shows the canvas, or nothing at all once it is put away. */
  show(): void {
    const gl = this.#gl;
    const { width, height, density } = this.#size;
    const wide = Math.round(width * density);
    const high = Math.round(height * density);
    if (this.#canvas.width !== wide || this.#canvas.height !== high) {
      this.#canvas.width = wide;
      this.#canvas.height = high;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, wide, high);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.#stretch === undefined) return;
    const { tint, glow } = this.#stretch;
    const lit = this.#lit;
    gl.useProgram(lit.program);
    gl.uniform1f(lit.at("Aspect"), width / height);
    const { left, top, right, bottom } = glow?.part ?? WHOLE_ROOM;
    gl.uniform4f(lit.at("Room"), left, top, right, bottom);
    gl.uniform3f(lit.at("Tint"), ...tint);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  putAway(): void {
    this.#stretch = undefined;
    this.show();
  }
}
