// Draws surfaces with the program that each needs, and tells a program only what it
// doesn't know already.

import { Program, type Values } from "../gl/program.ts";
import type { HeldShape } from "./shapes.ts";
import {
  type Countries,
  type Place,
  partText,
  surfaceText,
} from "./text/index.ts";

type Gl = WebGL2RenderingContext;

const isSame = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** A program with what it was last told. */
class Told {
  readonly program: Program;
  readonly #numbers = new Map<string, number>();
  readonly #lists = new Map<string, readonly number[]>();

  constructor(program: Program) {
    this.program = program;
  }

  number(name: string, value: number): void {
    if (this.#numbers.get(name) === value) return;
    this.#numbers.set(name, value);
    this.program.set(name, value);
  }

  list(name: string, value: readonly number[]): void {
    const had = this.#lists.get(name);
    if (had === value || (had && isSame(had, value))) return;
    this.#lists.set(name, value);
    this.program.set(name, value);
  }
}

export interface Drawing {
  readonly values: Values;
  /** Whether it is near enough to lie in the shadow of the shadow maps. */
  readonly isShaded: boolean;
  /** Whether parts are asked for in the place of colors. */
  readonly isOfParts: boolean;
}

/** How `uShadowOn` says that a thing takes all shadows, or only those of the clouds. */
export const shadowOn = (isShaded: boolean): number => (isShaded ? 1 : 0.5);

/** The four programs of the land, or the two of things. */
export class Painter {
  readonly #told: ReadonlyMap<string, Told>;
  readonly #parting: ReadonlyMap<string, Told>;
  #now: Told | undefined;

  constructor(gl: Gl, place: Place, countries: readonly Countries[]) {
    this.#told = new Map(
      countries.flatMap((some) =>
        (["ramps", "shares"] as const).map((paint) => [
          `${paint} ${some}`,
          new Told(new Program(gl, surfaceText(place, paint, some))),
        ]),
      ),
    );
    this.#parting = new Map(
      (["ramps", "shares"] as const).map((paint) => [
        paint,
        new Told(new Program(gl, partText(place, paint))),
      ]),
    );
  }

  get programs(): readonly Program[] {
    return [...this.#told.values()].map(({ program }) => program);
  }

  /** Those that tell parts. They are only needed where somebody asks for them. */
  get parting(): readonly Program[] {
    return [...this.#parting.values()].map(({ program }) => program);
  }

  /** Somebody else may have used another program since. */
  begin(): void {
    this.#now = undefined;
  }

  #use(told: Told, values: Values): void {
    if (told === this.#now) return;
    told.program.use(values);
    this.#now = told;
  }

  /** Makes everything ready to draw a shape but for its vertex array. `drape` is asked for by things alone. */
  prepare(
    { rows, styles, patch, rough, second }: HeldShape,
    { values, isShaded, isOfParts }: Drawing,
    { countries = "given", drape }: { countries?: Countries; drape?: number },
  ): void {
    const paint = rows ? "shares" : "ramps";
    const told = isOfParts
      ? this.#parting.get(paint)
      : this.#told.get(`${paint} ${countries}`);
    if (!told) throw new Error(`Nobody draws ${paint} of ${countries} here.`);
    this.#use(told, values);
    told.number("uShadowOn", shadowOn(isShaded));
    if (drape !== undefined) told.number("uDrape", drape);
    told.number("uPatch", patch);
    told.number("uRough", rough);
    if (rows) {
      told.list("uRows4", rows);
      return;
    }
    told.number("uRow2", second);
    told.number("uStyles", (styles?.length ?? 0) / 4);
    if (styles) told.list("uStyle", styles);
  }
}
