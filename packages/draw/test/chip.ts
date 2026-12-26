interface Shader {
  text: string;
}
interface Linked {
  readonly shaders: Shader[];
}

/** How a chip calls the types of a shader. */
const TYPES: Readonly<Record<string, string>> = {
  float: "FLOAT",
  int: "INT",
  vec2: "FLOAT_VEC2",
  vec3: "FLOAT_VEC3",
  vec4: "FLOAT_VEC4",
  mat4: "FLOAT_MAT4",
};
const typeOf = (name: string): string =>
  TYPES[name] ??
  name
    .replace("usampler", "UNSIGNED_INT_SAMPLER_")
    .replace("sampler", "SAMPLER_")
    .replace(/(?<=\dD)(?=[A-Z])/, "_")
    .toUpperCase();

/** All that the shaders of a program ask for. */
const uniformsOf = ({
  shaders,
}: Linked): readonly { readonly name: string; readonly type: string }[] =>
  shaders.flatMap(({ text }) =>
    [...text.matchAll(/uniform (?:highp )?(\w+) ([^;]+);/g)].flatMap(
      ([, type = "", names = ""]) =>
        names
          .split(",")
          .map((name) => ({ name: name.trim(), type: typeOf(type) })),
    ),
  );

/** A graphics chip that takes everything and draws nothing, for tests of what is decided beside the drawing. */
export function idleChip(): WebGL2RenderingContext {
  const answers: Readonly<Record<string, (...of: never[]) => unknown>> = {
    getExtension: () => null,
    isContextLost: () => false,
    createShader: (): Shader => ({ text: "" }),
    shaderSource: (shader: Shader, text: string): void => {
      Object.assign(shader, { text });
    },
    createProgram: (): Linked => ({ shaders: [] }),
    attachShader: (program: Linked, shader: Shader): void => {
      program.shaders.push(shader);
    },
    getProgramParameter: (program: Linked, asked: string) =>
      asked === "ACTIVE_UNIFORMS" ? uniformsOf(program).length : true,
    getActiveUniform: (program: Linked, i: number) => uniformsOf(program)[i],
  };
  return new Proxy({} as WebGL2RenderingContext, {
    get: (_, name): unknown => {
      const asked = String(name);
      if (/^[A-Z_0-9]+$/.test(asked)) return asked;
      return answers[asked] ?? ((): unknown => ({ made: asked }));
    },
  });
}
