// One thing by itself, with nothing around it: no land, no world and no list of what
// is seen. It is drawn by the same drawers and in the same light as in a picture of
// the world, so it can be laid into one where it will stand.

import { distance } from "@gaia/numbers";
import type { Moment } from "@gaia/palettes";
import type { Blend, Look, Stand } from "@gaia/pieces";
import { fetched } from "../gl/fetched.ts";
import { Film } from "../gl/film.ts";
import { prepared } from "../gl/program.ts";
import type { CountryMap } from "../light/country-map.ts";
import type { DryMap } from "../light/dry-land.ts";
import type { Dyes } from "../light/dyes.ts";
import type { StandingLamp } from "../light/lamps.ts";
import { Light } from "../light/light.ts";
import { Marks, type Thing as Leaves, nearName } from "../marks/index.ts";
import { Surfaces, type Thing as Walls } from "../surfaces/index.ts";
import { MARK_DYES } from "../surfaces/parts.ts";
import {
  type Camera,
  type Eye,
  type Opening,
  cameraOf,
  cutOut,
} from "../view/camera.ts";
import { expose } from "../view/expose.ts";
import { type Drawn, type Frame, frameOf } from "../view/frame.ts";
import type { Group, Piece, Seen } from "../view/seen.ts";
import { PER_STAND, writeStand } from "../view/stand.ts";
import { Ground, type HeightAt } from "./ground.ts";
import { type Box, around, openingRound } from "./opening.ts";
import { type PartFilms, facesOf } from "./faces.ts";
import { type Films, Spots } from "./spots.ts";

type Gl = WebGL2RenderingContext;

/** What stands alone, as the builder made it. */
export interface Lone {
  readonly thing: Leaves &
    Walls & {
      readonly build: string;
      /** Which way its front looks. */
      readonly front: number;
      readonly look: Look;
    };
  /** The shared parts that it and its yard use. */
  readonly parts: { readonly marks: Uint32Array; readonly heads: Float32Array };
  /** Close-up marks of a tree as painted. */
  readonly near?: Look["bags"];
  /** What was built round it, in the world's own meters. */
  readonly yard?: { readonly look: Look };
  readonly stand: Stand;
}

/** The land that things stand on. Nothing of it is drawn. */
export interface Setting {
  /** How high the ground lies. What is built into it is not seen. */
  readonly heightAt: HeightAt;
  readonly dry: DryMap;
  /** The countries whose air everything is seen in. */
  readonly air: Blend;
  /** Palette regions for yards and still pieces. Defaults to a single country. */
  readonly countries?: CountryMap;
  /** Lamps that glow at night. */
  readonly lamps?: readonly StandingLamp[];
}

/** The whole picture that the thing is a part of, in spots. */
export interface View {
  readonly eye: Eye;
  /** The angle from the lower edge of the picture to the upper one, in radians. */
  readonly upright: number;
  readonly width: number;
  readonly height: number;
  readonly moment: Moment;
  /** How thick the air is, as a share of that of its country. */
  readonly haze: number;
  /** Overrides the setting's air blend for this view. */
  readonly air?: Blend;
  /** Near plane distance in meters. */
  readonly near?: number;
  /** Film samples per spot across and down. */
  readonly fine?: number;
}

/** The part of a picture that a thing takes. */
export interface Portrait extends Opening {
  /** Red, green, blue and how much of the spot is covered, 0 to 255, row by row from the upper left. The color is that of the thing alone, also where it covers little of a spot. */
  readonly colors: Uint8Array;
  /** For each spot its number in `PARTS` and how the surface there faces, x, y and z, each from -1 to 1 as 0 to 255. Where leaves hang on a wall it is the way of the wall. A spot has one answer, and nothing is mixed at an edge. */
  readonly faces: Uint8Array;
}

/** About so many rows a picture of a whole world is drawn with. With as many here each thing gets the marks that it has there. */
const ROWS = 2700;
const NEAR = 1;
const FAR = 20_000;
const BLACK = [0, 0, 0] as const;
const WHITE = [1, 1, 1] as const;
/** Meters that leaves may reach out of the box of what they grow on. */
const SPARE = 0.5;

const YARD: Piece = {
  name: "yard",
  kind: "yard",
  middle: 0,
  edge: 0,
  isShared: false,
};

/** Things have their own colors, and by day no lamp is lit. */
const ONE_COUNTRY = { n: 1, span: 1, shares: Uint8Array.of(255, 0, 0, 0) };

const IDENTITY = Float32Array.from({ length: 16 }, (_, i) =>
  i % 5 === 0 ? 1 : 0,
);
const NOTHING_HIDDEN = [0, 0, 0, 0] as const;
/** Thrown shadows end 50 meters from the eye, and whoever paints a world stands farther off. */
const NO_SHADOWS = {
  uSoft: 0,
  uTurn: 0,
  uShadowM: IDENTITY,
  uShadowMB: IDENTITY,
  uShadeSpanAt: -1,
} as const;

function boxOf({ thing, stand }: Lone): Box {
  const { at, scale } = stand;
  const wide = thing.radius * scale + SPARE;
  return {
    low: [at[0] - wide, at[1] - SPARE, at[2] - wide],
    high: [at[0] + wide, at[1] + thing.height * scale + SPARE, at[2] + wide],
  };
}

/** The rows of a picture from the upper one on. */
function turnedOver(rows: Uint8Array, width: number): Uint8Array {
  const long = width * 4;
  const made = new Uint8Array(rows.length);
  for (let from = 0; from < rows.length; from += long) {
    made.set(rows.subarray(from, from + long), rows.length - long - from);
  }
  return made;
}

export class Alone {
  readonly #gl: Gl;
  readonly #marks: Marks;
  readonly #surfaces: Surfaces;
  readonly #light: Light;
  readonly #air: Blend;
  readonly #ground: Ground;
  readonly #films: readonly [Film, Film];
  /** Every pixel of it has one part. */
  readonly #parts: Film;
  readonly #spots: Spots;
  readonly #stands: WebGLBuffer;
  /** Ends with the last picture that was asked for. */
  #last: Promise<unknown> = Promise.resolve();

  private constructor(
    gl: Gl,
    { heightAt, dry, air, countries = ONE_COUNTRY, lamps = [] }: Setting,
  ) {
    this.#gl = gl;
    this.#marks = new Marks(gl, () => false);
    this.#surfaces = new Surfaces(gl, () => false);
    this.#air = air;
    this.#ground = new Ground(gl, heightAt);
    this.#light = new Light(gl, {
      size: dry.span,
      glades: [],
      lamps,
      dry,
      countries,
    });
    this.#films = [new Film(gl), new Film(gl)];
    this.#parts = new Film(gl, 0);
    this.#spots = new Spots(gl);
    this.#stands = gl.createBuffer();
  }

  /** `gl` has to be a context that nobody else draws with, because the pictures that shaders share stay bound in it. */
  static async open(gl: Gl, setting: Setting): Promise<Alone> {
    const alone = new Alone(gl, setting);
    const own = [...alone.#drawers, alone.#light];
    const programs = own.flatMap((part) => part.programs);
    await Promise.all([
      alone.#marks.paintBrushes(),
      prepared([...programs, ...alone.#surfaces.parting, alone.#spots.program]),
    ]);
    return alone;
  }

  get #drawers(): readonly Drawn[] {
    return [this.#ground, this.#surfaces, this.#marks];
  }

  /** The thing as it is seen in a picture, or undefined where it stands beside it. Several may be asked for at once and are drawn one after another. */
  picture(lone: Lone, view: View): Promise<Portrait | undefined> {
    const next = this.#last.then(() => this.#picture(lone, view));
    this.#last = next.catch(() => {});
    return next;
  }

  async #picture(
    lone: Lone,
    { eye, upright, width, height, near = NEAR, fine: asked, ...hour }: View,
  ): Promise<Portrait | undefined> {
    const fine = asked ?? Math.max(1, Math.round(ROWS / height));
    const whole = cameraOf(
      eye,
      {
        upright,
        near,
        far: FAR,
        width: width * fine,
        height: height * fine,
        fine: 1,
      },
      this.#films[0].isTurned,
    );
    const boxes = [boxOf(lone), ...(lone.yard ? [lone.yard.look] : [])];
    const opening = openingRound(boxes, whole, fine);
    if (opening === undefined) return undefined;
    const camera = cutOut(whole, {
      x: opening.x * fine,
      y: opening.y * fine,
      width: opening.width * fine,
      height: opening.height * fine,
    });
    this.#hold(lone);
    this.#ground.lie(around(boxes));
    const frame = this.#frameOf(camera, lone, hour);
    const rows = this.#spots.of(this.#exposed(frame), opening, fine);
    const parts = this.#partsIn(camera, lone, hour);
    this.#release(lone);
    const [colors, films] = await Promise.all([rows, parts]);
    return {
      ...opening,
      colors: turnedOver(colors, opening.width),
      faces: facesOf(films, opening, fine),
    };
  }

  #exposed(frame: Frame): Films {
    const drawers = this.#drawers;
    const [first, second] = this.#films;
    expose(frame, { film: first, drawers, empty: BLACK });
    expose(frame, { film: second, drawers, empty: WHITE });
    return { onBlack: first.develop(), onWhite: second.develop() };
  }

  /** Draws the parts of the surfaces, and then the dyes of the marks before surfaces that have none. */
  async #partsIn(
    camera: Camera,
    lone: Lone,
    { moment, air }: Pick<View, "air" | "moment">,
  ): Promise<PartFilms> {
    const { film } = camera;
    const [ground, surfaces] = [this.#ground, this.#surfaces];
    const frame = this.#frameOf(camera, lone, {
      moment,
      haze: 0,
      ...(air && { air }),
    });
    const parted = { ...frame, isOfParts: true };
    expose(parted, { film: this.#parts, drawers: [ground, surfaces] });
    const told = this.#read(this.#parts, film);
    const [dyed] = this.#films;
    const inDyes = (drawer: Drawn, dyes: Dyes): Drawn => ({
      programs: drawer.programs,
      draw: (own): void => this.#light.dyed(dyes, () => drawer.draw(own)),
      drop: (): void => {},
    });
    const drawers = [
      ground,
      inDyes(surfaces, {}),
      inDyes(this.#marks, MARK_DYES),
    ];
    expose(frame, { film: dyed, drawers });
    const marks = this.#read(dyed, film);
    return { surfaces: await told, marks: await marks };
  }

  /** Every pixel of a film, once the chip has drawn it. */
  #read(film: Film, { width, height }: Opening): Promise<Uint8Array> {
    const gl = this.#gl;
    const target = gl.createFramebuffer();
    const picture = film.develop();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    const at = [gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D] as const;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, ...at, picture, 0);
    const bytes = new Uint8Array(width * height * 4);
    const coming = fetched(gl, { width, height }, bytes);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    return coming;
  }

  #hold({ thing, parts, near, yard }: Lone): void {
    const [marks, surfaces] = [this.#marks, this.#surfaces];
    marks.holdParts(parts.marks, parts.heads);
    marks.holdThing(thing.build, thing);
    if (near) marks.holdNear(thing.build, near);
    surfaces.holdThing(thing.build, thing);
    if (yard) {
      marks.holdPiece(YARD.name, yard);
      surfaces.holdStill(YARD.name, { shapes: yard.look, box: yard.look });
    }
  }

  #frameOf(
    camera: Camera,
    { thing, yard, stand }: Lone,
    { moment, haze, air }: Pick<View, "air" | "haze" | "moment">,
  ): Frame {
    const gl = this.#gl;
    const stands = new Float32Array(PER_STAND);
    writeStand(stands, 0, stand, thing.front);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#stands);
    gl.bufferData(gl.ARRAY_BUFFER, stands, gl.STREAM_DRAW);
    const away = distance(camera.eye.at, stand.at);
    const group: Group = {
      build: thing.build,
      kind: thing.kind,
      first: 0,
      count: 1,
      things: [0],
      shared: [0],
      nearest: away,
      farthest: away,
      largest: stand.scale,
    };
    const seen: Seen = {
      stands,
      buffer: this.#stands,
      near: [group],
      far: [],
      limbs: [],
      pieces: yard ? [{ ...YARD, middle: away, edge: away }] : [],
      cells: [],
    };
    const { at: eye } = camera.eye;
    const lit = this.#light.at({
      moment,
      eye,
      colors: air ?? this.#air,
      haze,
      isExact: true,
    });
    const light = { ...lit.values, ...NO_SHADOWS };
    const how = { time: moment.seconds, shaded: 0, seen };
    return frameOf(camera, how, light, { uOccInfo: NOTHING_HIDDEN });
  }

  #release({ thing, near }: Lone): void {
    if (near) this.#marks.release(nearName(thing.build));
    for (const drawer of [this.#marks, this.#surfaces]) {
      drawer.release(thing.build);
      drawer.release(YARD.name);
    }
  }

  drop(): void {
    const own = [...this.#drawers, this.#light, this.#spots];
    const films = [...this.#films, this.#parts];
    for (const part of [...own, ...films]) part.drop();
    this.#gl.deleteBuffer(this.#stands);
  }
}
