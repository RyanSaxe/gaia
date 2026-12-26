// Why no painted world came of some code.

/** `empty`: the folder holds no code that Gaia can read. `read`: its code could not be read. `room`: the disk has no room for the world. `build`: anything else, which is a fault of Gaia. */
export type Why = "empty" | "read" | "room" | "build";

export class Unbuilt extends Error {
  readonly why: Why;
  constructor(why: Why, message: string) {
    super(message);
    this.why = why;
  }
}

export const whyOf = (error: unknown): Why =>
  error instanceof Unbuilt ? error.why : "build";
