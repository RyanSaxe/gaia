// A graphics chip on paper: it keeps account of what it holds and what it is told to
// draw, and paints nothing.

export interface Drawn {
  /** How many corners are named, and for how many things. */
  readonly corners: number;
  readonly things: number;
  readonly program: string;
  /** Numbers that the program was told by name. */
  readonly told: Readonly<Record<string, unknown>>;
}

interface Program {
  text: string;
  readonly told: Record<string, unknown>;
}

/** Floats that were laid into a picture, four to a dot. */
export interface Uploaded {
  readonly wide: number;
  readonly high: number;
  readonly numbers: Float32Array;
}

const UNIFORM = /uniform (?:highp )?(\w+) ([^;]+);/g;

/** Every uniform of a program with its type. */
function uniformsIn(text: string): { name: string; type: string }[] {
  const found = new Map<string, string>();
  for (const [, type = "", names = ""] of text.matchAll(UNIFORM)) {
    for (const name of names.split(",")) {
      found.set(name.trim().replace(/\[.*\]$/, ""), type);
    }
  }
  return [...found].map(([name, type]) => ({ name, type }));
}

const TYPES: Readonly<Record<string, string>> = {
  float: "FLOAT",
  int: "INT",
  vec2: "FLOAT_VEC2",
  vec3: "FLOAT_VEC3",
  vec4: "FLOAT_VEC4",
  mat4: "FLOAT_MAT4",
};
/** The chip has a word of its own for each kind of picture. */
const typeOf = (type: string): string =>
  TYPES[type] ??
  type
    .replace(/([a-z])([A-Z0-9])/, "$1_$2")
    .replace(/^usampler/, "unsigned_int_sampler")
    .replace(/(Shadow|Array)$/, "_$1")
    .toUpperCase();

function tell(
  { program, name }: { program: Program; name: string },
  value: unknown,
): void {
  program.told[name] = value;
}

/** The most characters a shader may have. Microsoft's compiler, which every Windows computer has, took minutes over one that held its long lists of numbers as constants. Such lists belong into a picture. */
const LONGEST = 40_000;

/** What a part of a picture is laid on the chip with. */
type Upload = [
  target: string,
  level: number,
  x: number,
  y: number,
  wide: number,
  high: number,
  format: string,
  type: string,
  numbers: ArrayBufferView | null,
];

export class PaperChip {
  readonly drawn: Drawn[] = [];
  /** The numbers that were last written into each buffer that is written anew for every picture, in the order of the draws. */
  readonly written: Float32Array[] = [];
  /** Every program that was made, with its shaders in one text. */
  readonly programs: Program[] = [];
  /** The pictures of floats, in the order in which they came. */
  readonly uploaded: Uploaded[] = [];
  /** What is on the chip, each with its bytes. */
  readonly held = new Map<object, number>();
  /** The picture that lies in each texture unit. */
  readonly pictures = new Map<string, object | null>();
  /** How wide and high the part of the target is that is drawn on now. */
  size: readonly [width: number, height: number] = [0, 0];
  #unit = "";
  #program: Program | undefined;
  readonly #bound = new Map<string, object | null>();

  /** The chip as a program sees it. */
  readonly gl: WebGL2RenderingContext;
  readonly #maxTextureSize: number;
  /** Width and height of every picture made with `texStorage2D`. */
  readonly allocated: (readonly [width: number, height: number])[] = [];

  constructor(maxTextureSize = 16_384) {
    this.#maxTextureSize = maxTextureSize;
    const calls = this.#calls();
    this.gl = new Proxy({} as WebGL2RenderingContext, {
      get: (_, name): unknown => {
        const asked = String(name);
        if (/^[A-Z_0-9]+$/.test(asked)) return asked;
        return calls[asked] ?? ((): null => null);
      },
    });
  }

  #calls(): Record<string, (...args: never[]) => unknown> {
    const make = (): object => {
      const made = {};
      this.held.set(made, 0);
      return made;
    };
    const drop = (made: object): void => {
      this.held.delete(made);
    };
    const draw = (corners: number, things = 1): void => {
      if (!this.#program) throw new Error("Nothing says how to draw.");
      const { text, told } = this.#program;
      this.drawn.push({ corners, things, program: text, told: { ...told } });
    };
    return {
      createBuffer: make,
      createVertexArray: make,
      createTexture: make,
      deleteBuffer: drop,
      deleteVertexArray: drop,
      deleteTexture: drop,
      viewport: (_x: number, _y: number, width: number, height: number) =>
        void (this.size = [width, height]),
      activeTexture: (unit: string) => void (this.#unit = unit),
      bindTexture: (_target: string, picture: object | null) =>
        void this.pictures.set(this.#unit, picture),
      bindBuffer: (target: string, buffer: object) =>
        void this.#bound.set(target, buffer),
      bufferData: (target: string, data: ArrayBufferView | number): void => {
        const bytes = typeof data === "number" ? data : data.byteLength;
        this.held.set(this.#bound.get(target) as object, bytes);
      },
      bufferSubData: (
        _target: string,
        _to: number,
        data: Float32Array,
        from: number,
        count: number,
      ) => void this.written.push(data.slice(from, from + count)),
      texStorage2D: (
        _target: string,
        _levels: number,
        _format: string,
        wide: number,
        high: number,
      ): void => {
        if (wide > this.#maxTextureSize || high > this.#maxTextureSize) {
          throw new Error(
            `Texture ${wide}x${high} exceeds ${this.#maxTextureSize}.`,
          );
        }
        this.allocated.push([wide, high]);
      },
      texSubImage2D: (...[, , , , wide, high, , , numbers]: Upload): void => {
        if (!(numbers instanceof Float32Array)) return;
        this.uploaded.push({ wide, high, numbers });
      },
      getParameter: (what: string) =>
        what === "MAX_TEXTURE_SIZE" ? this.#maxTextureSize : [1, 511],
      checkFramebufferStatus: () => "FRAMEBUFFER_COMPLETE",
      createProgram: (): Program => {
        const program = { text: "", told: {} };
        this.programs.push(program);
        return program;
      },
      createShader: () => ({ text: "" }),
      shaderSource: (shader: { text: string }, text: string): void => {
        if (text.length > LONGEST) {
          throw new Error(`A shader has ${text.length} characters.`);
        }
        shader.text = text;
      },
      attachShader: (program: Program, shader: { text: string }) =>
        void (program.text += shader.text),
      getProgramParameter: (program: Program, what: string) =>
        what === "LINK_STATUS" || uniformsIn(program.text).length,
      getActiveUniform: (program: Program, i: number): object | undefined => {
        const own = uniformsIn(program.text)[i];
        return own && { name: own.name, type: typeOf(own.type) };
      },
      getUniformLocation: (program: Program, name: string) => ({
        program,
        name,
      }),
      useProgram: (program: Program) => void (this.#program = program),
      uniform1f: tell,
      uniform1i: tell,
      uniform3fv: tell,
      uniform4fv: tell,
      drawArraysInstanced: (
        _mode: string,
        _first: number,
        corners: number,
        things: number,
      ) => draw(corners, things),
      drawElements: (_mode: string, corners: number) => draw(corners),
      drawElementsInstanced: (
        _mode: string,
        corners: number,
        _type: string,
        _first: number,
        things: number,
      ) => draw(corners, things),
    };
  }
}

/** A browser paints the sheet of brushes. Here nobody looks at it. */
export class BlankCanvas {
  getContext(): unknown {
    const pixels = { data: new Uint8ClampedArray(1024 * 1024 * 4) };
    const answers = (name: string | symbol): unknown =>
      name === "getImageData" ? pixels : { addColorStop: (): void => {} };
    return new Proxy(
      {},
      {
        get: (_, name) => (): unknown => answers(name),
        set: () => true,
      },
    );
  }
}
