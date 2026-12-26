// The sky behind everything: its bare colors with the sun, the moon and the stars, the
// painted clouds, and land's end.

import type { Sky as PaintedSky, StandingCloud } from "@gaia/sky";
import { Program, type Values } from "../gl/program.ts";
import type { Lighting } from "../light/light.ts";
import type { Camera } from "../view/camera.ts";
import { type CloudPictures, cloudPictures } from "./cloud-pictures.ts";
import { CLOUDS, CloudDrawer, cloudValues } from "./clouds.ts";
import { DOME, domeValues } from "./dome.ts";
import { hourValues } from "./hour.ts";
import {
  type LandEndOf,
  type LandEndPainter,
  type LandPictures,
} from "./land-end/pictures.ts";
import { CORNERS, SHOWN, shownValues } from "./land-end/shown.ts";

export class Sky {
  readonly programs: readonly [dome: Program, clouds: Program, land: Program];
  readonly #gl: WebGL2RenderingContext;
  readonly #clouds: CloudDrawer;
  readonly #cloudPictures: CloudPictures;
  readonly #land: LandPictures;

  private constructor(
    gl: WebGL2RenderingContext,
    painted: PaintedSky,
    clouds: CloudPictures,
    land: LandPictures,
  ) {
    this.#gl = gl;
    this.programs = [
      new Program(gl, DOME),
      new Program(gl, CLOUDS),
      new Program(gl, SHOWN),
    ];
    this.#cloudPictures = clouds;
    this.#clouds = new CloudDrawer(gl, this.programs[1], clouds, painted);
    this.#land = land;
  }

  /** Paints land's end and brings the clouds to the chip. That takes a second or two, in pieces, and others may draw in between. */
  static async of(
    gl: WebGL2RenderingContext,
    painted: PaintedSky,
    landEnd: LandEndOf & { readonly painter: LandEndPainter },
  ): Promise<Sky> {
    const clouds = await cloudPictures(gl, painted);
    const land = await landEnd.painter.paint(landEnd);
    return new Sky(gl, painted, clouds, land);
  }

  /** Draws it behind all that is there. It has to be called from `Film.atHorizon`. */
  draw(
    camera: Camera,
    lighting: Lighting,
    clouds: readonly StandingCloud[],
  ): void {
    const gl = this.#gl;
    const [dome, , land] = this.programs;
    const values: Values = {
      ...hourValues(lighting),
      ...domeValues(camera.matrix, lighting),
      ...cloudValues(lighting),
      ...shownValues(lighting),
      uSee: turnedAlone(camera.matrix),
    };
    gl.depthMask(false);
    dome.use(values);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.#clouds.draw(camera, lighting, values, clouds);
    land.use(values);
    for (const [name, picture] of Object.entries(this.#land)) {
      land.bind(name, gl.TEXTURE_2D, picture);
    }
    gl.drawArrays(gl.TRIANGLES, 0, CORNERS);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }

  drop(): void {
    for (const program of this.programs) program.drop();
    const pictures = { ...this.#cloudPictures, ...this.#land };
    for (const picture of Object.values(pictures)) {
      this.#gl.deleteTexture(picture);
    }
  }
}

/** The camera's matrix without the place of the eye, for what is endlessly far. */
function turnedAlone(matrix: Float32Array): Float32Array {
  const turned = matrix.slice();
  turned.fill(0, 12);
  return turned;
}
