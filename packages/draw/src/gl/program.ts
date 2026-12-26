// Shader programs that nobody has to wait for. A graphics chip that has never seen
// ours takes a tenth of a second and more for each, and asking a program for anything
// before it is done stops the whole page. So `prepared` asks only the one question
// that stops nothing.

import { OWN, UNITS } from "./units.ts";

type Gl = WebGL2RenderingContext;
export type Value = number | Float32Array | readonly number[];
export type Values = Readonly<Record<string, Value>>;

interface Uniform {
  readonly at: WebGLUniformLocation;
  readonly type: GLenum;
}

/** The first complaints of the compiler, each with the line it is about. */
function annotated(log: string, text: string): string {
  const lines = text.split("\n");
  return log
    .split("\n")
    .slice(0, 6)
    .map((complaint) => {
      const at = /ERROR:\s*\d+:(\d+)/.exec(complaint);
      return at === null
        ? complaint
        : `${complaint}\n  > ${lines[Number(at[1]) - 1] ?? ""}`;
    })
    .join("\n");
}

function setNumber(
  gl: Gl,
  at: WebGLUniformLocation,
  type: GLenum,
  value: number,
): void {
  switch (type) {
    case gl.FLOAT:
      return gl.uniform1f(at, value);
    case gl.INT:
    case gl.BOOL:
      return gl.uniform1i(at, value);
    case gl.UNSIGNED_INT:
      return gl.uniform1ui(at, value);
    default:
      throw new Error(
        `One number can't be given to a uniform of type ${type}.`,
      );
  }
}

function setUniform(gl: Gl, { at, type }: Uniform, value: Value): void {
  if (typeof value === "number") return setNumber(gl, at, type, value);
  switch (type) {
    case gl.FLOAT:
      return gl.uniform1fv(at, value);
    case gl.FLOAT_VEC2:
      return gl.uniform2fv(at, value);
    case gl.FLOAT_VEC3:
      return gl.uniform3fv(at, value);
    case gl.FLOAT_VEC4:
      return gl.uniform4fv(at, value);
    case gl.FLOAT_MAT4:
      return gl.uniformMatrix4fv(at, false, value);
    default:
      throw new Error(`No list can be given to a uniform of type ${type}.`);
  }
}

const samplersOf = (gl: Gl): ReadonlySet<GLenum> =>
  new Set([
    gl.SAMPLER_2D,
    gl.SAMPLER_3D,
    gl.SAMPLER_2D_SHADOW,
    gl.SAMPLER_2D_ARRAY,
    gl.UNSIGNED_INT_SAMPLER_2D,
    gl.UNSIGNED_INT_SAMPLER_2D_ARRAY,
  ]);

export interface ProgramText {
  /** What it draws, for messages. */
  readonly label: string;
  readonly vertex: string;
  readonly fragment: string;
}

/** A program that is compiled once somebody asks for it. */
export class Program {
  readonly #gl: Gl;
  readonly #text: ProgramText;
  readonly #beside: KHR_parallel_shader_compile | null;
  #begun?: { readonly program: WebGLProgram; readonly shaders: WebGLShader[] };
  #uniforms?: ReadonlyMap<string, Uniform>;
  #took?: Values;
  readonly #own = new Map<string, number>();

  constructor(gl: Gl, text: ProgramText) {
    this.#gl = gl;
    this.#text = text;
    this.#beside = gl.getExtension("KHR_parallel_shader_compile");
  }

  /** Has it compiled, and waits for nothing. */
  start(): WebGLProgram {
    if (this.#begun) return this.#begun.program;
    const gl = this.#gl;
    const program = gl.createProgram();
    const shaders = [
      [gl.VERTEX_SHADER, this.#text.vertex] as const,
      [gl.FRAGMENT_SHADER, this.#text.fragment] as const,
    ].map(([stage, text]) => {
      const shader = gl.createShader(stage) as WebGLShader;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.linkProgram(program);
    this.#begun = { program, shaders };
    return program;
  }

  /** Whether `use` would not have to wait. Asking starts it. */
  get isReady(): boolean {
    if (this.#uniforms) return true;
    const program = this.start();
    if (!this.#beside || this.#gl.isContextLost()) return true;
    const asked = this.#beside.COMPLETION_STATUS_KHR;
    return this.#gl.getProgramParameter(program, asked) === true;
  }

  /** Draws with it from now on. It takes the values that many programs share once, as long as they are the same object. */
  use(shared: Values): void {
    const uniforms = this.finish();
    this.#gl.useProgram(this.start());
    if (this.#took === shared) return;
    this.#took = shared;
    for (const [name, uniform] of uniforms) {
      const value = shared[name];
      if (value !== undefined) setUniform(this.#gl, uniform, value);
    }
  }

  /** Sets a value of its own while it is in use. It stays until `use` takes other shared values. A compiler leaves out what a shader doesn't read, so a name it doesn't have is no mistake. */
  set(name: string, value: Value): void {
    const uniform = this.finish().get(name);
    if (uniform) setUniform(this.#gl, uniform, value);
  }

  /** Gives it a picture of its own to read. Those that are shared lie in `UNITS`. */
  bind(name: string, target: GLenum, texture: WebGLTexture): void {
    const uniforms = this.finish();
    const unit = this.#own.get(name);
    if (unit === undefined) {
      const known = [...this.#own.keys(), ...uniforms.keys()].join(", ");
      throw new Error(`${this.#text.label} reads no ${name}, only ${known}.`);
    }
    this.#gl.activeTexture(this.#gl.TEXTURE0 + unit);
    this.#gl.bindTexture(target, texture);
  }

  /** Waits until it can be drawn with. */
  finish(): ReadonlyMap<string, Uniform> {
    if (this.#uniforms) return this.#uniforms;
    const gl = this.#gl;
    const program = this.start();
    const isLinked = gl.getProgramParameter(program, gl.LINK_STATUS) === true;
    if (!isLinked && !gl.isContextLost()) this.#complain(program);
    for (const shader of this.#begun?.shaders ?? []) gl.deleteShader(shader);
    this.#uniforms = this.#uniformsOf(program);
    console.warn(
      `trial: ${Math.round(performance.now())} ms, compiled ${this.#text.label}, ${this.#text.vertex.length} and ${this.#text.fragment.length} characters, ${this.#uniforms.size} values, lost ${gl.isContextLost()}`,
    );
    return this.#uniforms;
  }

  #complain(program: WebGLProgram): never {
    const { label, vertex, fragment } = this.#text;
    const gl = this.#gl;
    for (const [i, shader] of (this.#begun?.shaders ?? []).entries()) {
      if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) === true) continue;
      const [stage, text] =
        i === 0 ? ["vertex", vertex] : ["fragment", fragment];
      const log = (gl.getShaderInfoLog(shader) ?? "").replace("\0", "");
      throw new Error(`${label}, ${stage} shader:\n${annotated(log, text)}`);
    }
    throw new Error(`${label}: ${gl.getProgramInfoLog(program) ?? ""}`);
  }

  #uniformsOf(program: WebGLProgram): ReadonlyMap<string, Uniform> {
    const gl = this.#gl;
    const uniforms = new Map<string, Uniform>();
    gl.useProgram(program);
    const samplers = samplersOf(gl);
    const count = Number(gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS));
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i);
      const at = info && gl.getUniformLocation(program, info.name);
      if (!info || !at) continue;
      const name = info.name.replace(/\[0\]$/, "");
      if (samplers.has(info.type)) gl.uniform1i(at, this.#unitOf(name));
      else uniforms.set(name, { at, type: info.type });
    }
    return uniforms;
  }

  #unitOf(name: string): number {
    const shared = UNITS[name as keyof typeof UNITS];
    if (shared !== undefined) return shared;
    const unit = OWN[this.#own.size];
    if (unit === undefined) {
      throw new Error(`${this.#text.label} reads too many pictures.`);
    }
    this.#own.set(name, unit);
    return unit;
  }

  drop(): void {
    if (!this.#begun) return;
    for (const shader of this.#begun.shaders) this.#gl.deleteShader(shader);
    this.#gl.deleteProgram(this.#begun.program);
  }
}

const soon = (ms: number): Promise<void> =>
  new Promise((go) => {
    setTimeout(go, ms);
  });

/** Milliseconds between two questions, and those the page has for itself after every program. */
const ASK = 12;
const REST = 24;
/** How many are compiled beside each other. A chip's compiler has threads of its own. */
const BESIDE = 4;

/** Compiles programs, and never holds the page for longer than it takes to fetch one that is done. */
export async function prepared(
  programs: readonly Program[],
  each: (done: number) => void = () => {},
): Promise<void> {
  for (const [i, program] of programs.entries()) {
    while (!program.isReady) {
      for (const next of programs.slice(i + 1, i + BESIDE)) next.start();
      await soon(ASK);
    }
    program.finish();
    each(i + 1);
    await soon(REST);
  }
}

/** Waits until the chip has done what it was given, without stopping the page. */
export async function drawn(gl: Gl): Promise<void> {
  const end = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  if (!end) return;
  do {
    await soon(ASK);
  } while (
    !gl.isContextLost() &&
    gl.getSyncParameter(end, gl.SYNC_STATUS) === gl.UNSIGNALED
  );
  gl.deleteSync(end);
}
