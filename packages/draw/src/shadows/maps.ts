// Two shadow maps on the chip: the one in front, by which a person sees, and one
// behind it that is made in slices while nobody looks.

import type { Program } from "../gl/program.ts";
import { UNITS } from "../gl/units.ts";
import type { ShadowValues } from "../light/light.ts";
import { smoothly, textureOn } from "../light/texture.ts";
import { type Planes, planesOf } from "../view/camera.ts";
import { type Drawn, type LightValues, sliceOf } from "../view/frame.ts";
import type { Seen } from "../view/seen.ts";
import { shareOf } from "./share.ts";
import { SOFT, ShadeSpan } from "./span.ts";
import { SIZE, type Spot, TEXELS, sunViewOf } from "./view.ts";

type Gl = WebGL2RenderingContext;

/** What throws shadows. */
export interface Casters {
  /** Everything that may throw a shadow into a map, whatever is seen from the eye. The list has to stay as it is until the next call, because a map is made of it over several pictures. */
  readonly castersIn: (planes: Planes) => Seen;
  readonly drawers: readonly Drawn[];
  /** How high the ground lies. */
  readonly ground: (x: number, z: number) => number;
}

/** What the sway of leaves is frozen at in every map, or it would depend on when a map was made. */
const CALM = 0;

const NOWHERE = Float32Array.from({ length: 16 }, (_, i) =>
  i % 5 === 0 ? 1 : 0,
);

interface Chip {
  readonly depth: WebGLTexture;
  readonly target: WebGLFramebuffer;
}
type Number = 0 | 1;
const other = (map: Number): Number => (map === 0 ? 1 : 0);

export class ShadowMaps {
  readonly programs: readonly Program[];
  readonly #gl: Gl;
  readonly #casters: Casters;
  readonly #chips: readonly [Chip, Chip];
  readonly #lookups: [Float32Array, Float32Array] = [NOWHERE, NOWHERE];
  readonly #span: ShadeSpan;
  #front: Number = 0;
  #seen: Seen | undefined;

  constructor(gl: Gl, casters: Casters) {
    this.#gl = gl;
    this.#casters = casters;
    this.#chips = [chipOf(gl), chipOf(gl)];
    this.#span = new ShadeSpan(gl, 2);
    this.programs = this.#span.programs;
    this.bind();
  }

  #chip(map: Number): Chip {
    return this.#chips[map];
  }

  /** Lays the maps where shaders read them. Another pair of maps may have lain there meanwhile. */
  bind(): void {
    const gl = this.#gl;
    this.#span.bind();
    for (const [unit, map] of [
      [UNITS.uShadow, this.#front],
      [UNITS.uShadowB, other(this.#front)],
    ] as const) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.#chip(map).depth);
    }
  }

  /** Makes slice `part` of `parts` of the map behind. The map is whole after the last of them. */
  make(
    spot: Spot,
    [part, parts]: readonly [part: number, parts: number],
    light: LightValues,
  ): void {
    const gl = this.#gl;
    const map = other(this.#front);
    const { castersIn, drawers, ground } = this.#casters;
    const { from, matrix, lookup } = sunViewOf(spot, ground);
    if (part === 0) this.#seen = castersIn(planesOf(matrix));
    const seen = shareOf(this.#seen as Seen, part, parts);
    const slice = sliceOf(
      matrix,
      { from, pixels: TEXELS, seen, time: CALM },
      { ...light, uSun: spot.sun },
    );
    const { depth, target } = this.#chip(map);
    // Nobody may read what is being drawn.
    gl.activeTexture(gl.TEXTURE0 + UNITS.uShadowB);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, SIZE, SIZE);
    gl.colorMask(false, false, false, false);
    if (part === 0) gl.clear(gl.DEPTH_BUFFER_BIT);
    for (const drawer of drawers) drawer.cast?.(slice);
    gl.colorMask(true, true, true, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (part + 1 === parts) {
      this.#lookups[map] = lookup;
      this.#seen = undefined;
      withBareDepth(gl, depth, () => this.#span.draw(depth, map));
    }
    this.bind();
  }

  /** Brings the map behind to the front. */
  swap(): void {
    this.#front = other(this.#front);
    this.bind();
  }

  /** What shaders need, with the light turned so far from the front map to the one behind, 0 to 1. */
  valuesAt(turn: number): ShadowValues {
    return {
      uSoft: SOFT,
      uTurn: turn,
      uShadowM: this.#lookups[this.#front],
      uShadowMB: this.#lookups[other(this.#front)],
      uShadeSpanAt: this.#front,
    };
  }

  drop(): void {
    this.#span.drop();
    for (const { depth, target } of this.#chips) {
      this.#gl.deleteFramebuffer(target);
      this.#gl.deleteTexture(depth);
    }
  }
}

function chipOf(gl: Gl): Chip {
  const kind = gl.TEXTURE_2D;
  const depth = textureOn(gl, UNITS.uShadow, kind, smoothly(gl));
  gl.texStorage2D(kind, 1, gl.DEPTH_COMPONENT24, SIZE, SIZE);
  gl.texParameteri(kind, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(kind, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  const at = gl.DEPTH_ATTACHMENT;
  gl.framebufferTexture2D(gl.FRAMEBUFFER, at, kind, depth, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { depth, target };
}

/** A shadow map compares by itself. For a while its depth can be read as it is. */
function withBareDepth(gl: Gl, depth: WebGLTexture, read: () => void): void {
  const set = (compare: GLenum, filter: GLenum): void => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, compare);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  };
  set(gl.NONE, gl.NEAREST);
  read();
  set(gl.COMPARE_REF_TO_TEXTURE, gl.LINEAR);
}
