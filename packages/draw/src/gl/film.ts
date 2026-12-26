// What a picture is drawn on before the paper pass brings it to the screen: four
// samples for each pixel, and a depth that is fine enough far away.
//
// A usual depth buffer spends nearly all its steps on the first meters. With 24 bits
// and the near plane at 8 cm one step is 1 cm at 120 m. Turned round, with 1 at the
// near plane and 0 at the horizon, a float buffer has about the same share of the
// distance everywhere: some hundredths of a millimeter at 120 m. That needs
// EXT_clip_control, which Chrome, Electron and Safari have.

import type { Vec3 } from "@gaia/numbers";
import type { Lens } from "../view/camera.ts";

type Gl = WebGL2RenderingContext;

const SAMPLES = 4;
const BLACK: Vec3 = [0, 0, 0];

/** TypeScript doesn't know this extension yet. */
interface ClipControl {
  readonly LOWER_LEFT_EXT: GLenum;
  readonly NEGATIVE_ONE_TO_ONE_EXT: GLenum;
  readonly ZERO_TO_ONE_EXT: GLenum;
  clipControlEXT(origin: GLenum, depth: GLenum): void;
}

/** A depth that can be read, with one sample for each pixel. */
interface BareDepth {
  readonly texture: WebGLTexture;
  readonly target: WebGLFramebuffer;
}

interface Sheet {
  readonly width: number;
  readonly height: number;
  readonly many: WebGLFramebuffer;
  readonly one: WebGLFramebuffer;
  readonly picture: WebGLTexture;
  readonly parts: readonly WebGLRenderbuffer[];
  /** Only there once somebody has asked for it. */
  bare?: BareDepth;
}

export class Film {
  readonly #gl: Gl;
  readonly #clip: ClipControl | null;
  #sheet: Sheet | undefined;

  readonly #samples: number;

  /** With 0 samples a pixel has what lies at its middle, and nothing of what lies beside it. */
  constructor(gl: Gl, samples: number = SAMPLES) {
    this.#gl = gl;
    this.#samples = samples;
    this.#clip = gl.getExtension("EXT_clip_control") as ClipControl | null;
  }

  /** Whether 1 is near and 0 the horizon, so that near / depth is the distance. */
  get isTurned(): boolean {
    return this.#clip !== null;
  }

  /** The comparison that passes what is nearer or as near. Shadow maps keep the usual depth, whatever this says. */
  get nearer(): GLenum {
    return this.isTurned ? this.#gl.GEQUAL : this.#gl.LEQUAL;
  }

  /** The depth format of everything that is drawn with this depth. */
  get depth(): GLenum {
    return this.isTurned
      ? this.#gl.DEPTH_COMPONENT32F
      : this.#gl.DEPTH_COMPONENT24;
  }

  #sheetOf(width: number, height: number): Sheet {
    const had = this.#sheet;
    if (had?.width === width && had.height === height) return had;
    // Before new ones are made, or a drag at the window's edge would pile up hundreds of megabytes.
    this.drop();
    const gl = this.#gl;
    const buffer = (format: GLenum): WebGLRenderbuffer => {
      const made = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, made);
      gl.renderbufferStorageMultisample(
        gl.RENDERBUFFER,
        this.#samples,
        format,
        width,
        height,
      );
      return made;
    };
    const parts = [buffer(gl.RGBA8), buffer(this.depth)] as const;
    const many = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, many);
    for (const [i, at] of [
      gl.COLOR_ATTACHMENT0,
      gl.DEPTH_ATTACHMENT,
    ].entries()) {
      const part = parts[i] as WebGLRenderbuffer;
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, part);
    }
    const picture = this.#pictureOf(width, height);
    const one = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, one);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      picture,
      0,
    );
    this.#sheet = { width, height, many, one, picture, parts };
    return this.#sheet;
  }

  /** The finished picture, with smaller ones of itself for the glow of the paper pass. */
  #pictureOf(width: number, height: number): WebGLTexture {
    const gl = this.#gl;
    const picture = gl.createTexture();
    const levels = Math.floor(Math.log2(Math.max(width, height))) + 1;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, width, height);
    for (const [what, how] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const) {
      gl.texParameteri(gl.TEXTURE_2D, what, how);
    }
    return picture;
  }

  /** Turns the depth round, before `begin` clears it. `close` turns it back, and nothing with another depth may be drawn between. */
  open(): void {
    const gl = this.#gl;
    const clip = this.#clip;
    if (clip) {
      clip.clipControlEXT(clip.LOWER_LEFT_EXT, clip.ZERO_TO_ONE_EXT);
      gl.clearDepth(0);
    }
    gl.depthFunc(this.nearer);
  }

  /** Everything is drawn on an empty film from now on, which has the color `empty` where nothing is drawn. */
  begin(width: number, height: number, [red, green, blue]: Vec3 = BLACK): void {
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#sheetOf(width, height).many);
    gl.viewport(0, 0, width, height);
    gl.clearColor(red, green, blue, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  close(): void {
    const gl = this.#gl;
    const clip = this.#clip;
    if (clip) {
      clip.clipControlEXT(clip.LOWER_LEFT_EXT, clip.NEGATIVE_ONE_TO_ONE_EXT);
      gl.clearDepth(1);
    }
    gl.depthFunc(gl.LEQUAL);
  }

  /** The finished picture as a texture, one sample for each pixel. */
  develop(): WebGLTexture {
    const gl = this.#gl;
    if (!this.#sheet) throw new Error("Nothing was drawn on the film yet.");
    const { width: w, height: h, many, one, picture } = this.#sheet;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, many);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, one);
    const all = [0, 0, w, h] as const;
    gl.blitFramebuffer(...all, ...all, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    return picture;
  }

  /** How deep each pixel of the last picture lies, as a texture with one sample for each. It has to be asked for after `close` and before the next `begin`. */
  depths(): WebGLTexture {
    const gl = this.#gl;
    if (!this.#sheet) throw new Error("Nothing was drawn on the film yet.");
    const { width: w, height: h, many } = this.#sheet;
    const { target, texture } = (this.#sheet.bare ??= this.#bareOf(w, h));
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, many);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
    const all = [0, 0, w, h] as const;
    gl.blitFramebuffer(...all, ...all, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return texture;
  }

  #bareOf(width: number, height: number): BareDepth {
    const gl = this.#gl;
    const kind = gl.TEXTURE_2D;
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(kind, texture);
    gl.texStorage2D(kind, 1, this.depth, width, height);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    const at = gl.DEPTH_ATTACHMENT;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, at, kind, texture, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    return { texture, target };
  }

  /** How many meters ahead of the eye something with this depth lies, and `Infinity` where nothing was drawn. */
  metersAt(depth: number, { near, far }: Pick<Lens, "far" | "near">): number {
    if (this.isTurned) return near / depth;
    return depth === 1 ? Infinity : (far * near) / (far - depth * (far - near));
  }

  /** Draws something behind all that is there. */
  atHorizon(draw: () => void): void {
    const gl = this.#gl;
    const horizon = this.isTurned ? 0 : 1;
    gl.depthRange(horizon, horizon);
    draw();
    gl.depthRange(0, 1);
  }

  drop(): void {
    const gl = this.#gl;
    if (!this.#sheet) return;
    const { many, one, picture, parts, bare } = this.#sheet;
    gl.deleteFramebuffer(many);
    gl.deleteFramebuffer(one);
    gl.deleteTexture(picture);
    gl.deleteFramebuffer(bare?.target ?? null);
    gl.deleteTexture(bare?.texture ?? null);
    for (const part of parts) gl.deleteRenderbuffer(part);
    this.#sheet = undefined;
  }
}

/** There is no graphics chip here that Gaia can use. */
export class NoChip extends Error {}

/** A context to paint a world with. When it is lost, everything made with it is gone and has to be made anew. Whoever shows it may read the picture again later. */
export function contextOf(canvas: HTMLCanvasElement | OffscreenCanvas): Gl {
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    alpha: false,
    depth: false,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  });
  if (gl === null) throw new NoChip("This computer can't draw with WebGL 2.");
  const told = gl.getExtension("WEBGL_debug_renderer_info");
  const chip = String(
    gl.getParameter(told?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
  );
  const limits = [
    gl.MAX_TEXTURE_SIZE,
    gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS,
    gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS,
    gl.MAX_VERTEX_UNIFORM_VECTORS,
  ].map((of) => String(gl.getParameter(of)));
  console.warn(
    `trial: drawn by ${chip}, limits ${limits.join(", ")}, ${(gl.getSupportedExtensions() ?? []).join(" ")}`,
  );
  // Metal takes a flat value from a triangle's first corner and WebGL from its last, so
  // every index list would be rewritten at every draw. All corners of a triangle hold the
  // same flat values here, so the picture is the same.
  const flat = gl.getExtension("WEBGL_provoking_vertex");
  flat?.provokingVertexWEBGL(flat.FIRST_VERTEX_CONVENTION_WEBGL);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  return gl;
}
