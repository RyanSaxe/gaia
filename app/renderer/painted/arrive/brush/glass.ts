// Programs and pictures on the chip, as the painter's sheet needs them.

type Gl = WebGL2RenderingContext;

function shaderOf(gl: Gl, type: number, text: string): WebGLShader {
  const shader = gl.createShader(type);
  if (shader === null) throw new Error("The painter lost his canvas.");
  gl.shaderSource(shader, text);
  gl.compileShader(shader);
  return shader;
}

/** A program that may still be in the making. */
interface Begun {
  readonly program: WebGLProgram;
  readonly fragment: WebGLShader;
}
export interface Program {
  readonly program: WebGLProgram;
  /** Where a value goes, by its name without the first letter. */
  at(name: string): WebGLUniformLocation | null;
}
type Texts = readonly [vertex: string, fragment: string];

function begin(gl: Gl, [vertex, text]: Texts): Begun {
  const program = gl.createProgram();
  const fragment = shaderOf(gl, gl.FRAGMENT_SHADER, text);
  gl.attachShader(program, shaderOf(gl, gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  return { program, fragment };
}
function finished(gl: Gl, { program, fragment }: Begun): Program {
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    const why = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(fragment)];
    throw new Error(`The painter's brush is broken: ${why.join(" ")}`);
  }
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    at(name): WebGLUniformLocation | null {
      const known = places.get(name);
      if (known !== undefined) return known;
      const place = gl.getUniformLocation(program, `u${name}`);
      places.set(name, place);
      return place;
    },
  };
}
const rest = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Makes programs without asking anything that stops the chip. The page draws with the same one, and would stand still as long. */
export async function programsOf(
  gl: Gl,
  texts: readonly Texts[],
): Promise<Program[]> {
  const begun = texts.map((text) => begin(gl, text));
  const beside = gl.getExtension("KHR_parallel_shader_compile");
  const isDone = ({ program }: Begun): boolean =>
    beside === null ||
    gl.isContextLost() ||
    gl.getProgramParameter(program, beside.COMPLETION_STATUS_KHR) === true;
  while (!begun.every(isDone)) await rest(8);
  return begun.map((one) => finished(gl, one));
}

/** Makes a picture at a unit, where it stays. */
export function pictureAt(
  gl: Gl,
  unit: number,
  filter: number,
  fill: () => void,
): WebGLTexture {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  fill();
  return texture;
}

/** What is drawn into some pictures at once. */
export function targetOf(
  gl: Gl,
  ...pictures: readonly WebGLTexture[]
): WebGLFramebuffer {
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  const places = pictures.map((picture, i) => {
    const place = gl.COLOR_ATTACHMENT0 + i;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, place, gl.TEXTURE_2D, picture, 0);
    return place;
  });
  gl.drawBuffers(places);
  return target;
}
