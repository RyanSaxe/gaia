// Compiles the shader in one of its ways, paints a few strips with it, and says how long each took. A trial only.

import { LIMB_TEXT } from "../../packages/draw/src/surfaces/text/limb.ts";
import { sunAt } from "../../packages/sky/src/index.ts";
import { listsOnChip } from "../../packages/draw/src/sky/land-end/lists.ts";
import { BLOCK, LISTS, VALUES, type Way, writtenAs } from "./shaders.ts";

const [WIDE, HIGH, STRIPS] = [8192, 608, 16];
const SPAN = [-0.08, 0.345] as const;
const asked = new URLSearchParams(location.search);
const say = (what: string): void => console.warn(`trial: ${what}`);
const soon = (ms: number): Promise<void> =>
  new Promise((go) => setTimeout(go, ms));
const secs = (ms: number): string => `${(ms / 1000).toFixed(2)} s`;

const canvas = document.createElement("canvas");
const gl = canvas.getContext("webgl2") as WebGL2RenderingContext;
const beside = gl.getExtension("KHR_parallel_shader_compile");
gl.getExtension("EXT_color_buffer_float");

const VERTEX = `#version 300 es
precision highp float;
out vec2 u;
void main() {
  vec2 p = vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID >> 1)*4 - 1);
  u = p*.5 + .5;
  gl_Position = vec4(p, 0., 1.);
}
`;

async function compiled({
  label,
  vertex = VERTEX,
  fragment,
}: {
  label: string;
  fragment: string;
  vertex?: string;
}): Promise<WebGLProgram> {
  const from = performance.now();
  const program = gl.createProgram();
  for (const [stage, text] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(stage) as WebGLShader;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  const isReady = (): boolean =>
    !beside ||
    gl.getProgramParameter(program, beside.COMPLETION_STATUS_KHR) === true;
  while (!isReady()) await soon(4);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const logs = (gl.getAttachedShaders(program) ?? []).map((s) =>
      gl.getShaderInfoLog(s),
    );
    throw new Error(
      `${label}: ${gl.getProgramInfoLog(program)} ${logs.join(" ")}`,
    );
  }
  say(
    `COMPILED ${secs(performance.now() - from)} ${label}, ${fragment.length} characters`,
  );
  return program;
}

const drawn = async (): Promise<void> => {
  const end = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) as WebGLSync;
  gl.flush();
  do await soon(2);
  while (gl.getSyncParameter(end, gl.SYNC_STATUS) === gl.UNSIGNALED);
};

const bare = (target: GLenum): void => {
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
    gl.texParameteri(target, k, gl.NEAREST);
  }
};
const flat = (format: GLenum, wide: number, high: number): WebGLTexture => {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, wide, high);
  bare(gl.TEXTURE_2D);
  return texture;
};
function onto(targets: readonly WebGLTexture[], layer?: number): void {
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  for (const [k, texture] of targets.entries()) {
    const at = gl.COLOR_ATTACHMENT0 + k;
    if (layer === undefined) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, at, gl.TEXTURE_2D, texture, 0);
    } else gl.framebufferTextureLayer(gl.FRAMEBUFFER, at, texture, 0, layer);
  }
  gl.drawBuffers(targets.map((_, k) => gl.COLOR_ATTACHMENT0 + k));
}
function use(program: WebGLProgram, strip: number, listed: WebGLTexture): void {
  gl.useProgram(program);
  const at = (name: string): WebGLUniformLocation | null =>
    gl.getUniformLocation(program, name);
  gl.uniform4f(at("uStrip"), strip / STRIPS, 1 / STRIPS, ...SPAN);
  gl.uniform3fv(at("uSun"), sunAt(13));
  for (const [name, value] of Object.entries(VALUES)) {
    if (typeof value === "number") gl.uniform1i(at(name), value);
    else gl.uniform2fv(at(name), value);
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, listed);
  gl.uniform1i(at("uLists"), 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

async function painted(
  way: Way,
  strips: readonly number[],
): Promise<WebGLTexture[]> {
  const from = performance.now();
  const program = await compiled({
    label: "the form of land's end",
    fragment: writtenAs(way),
  });
  say(`ALL COMPILED ${secs(performance.now() - from)} ${way}`);
  const listed = listsOnChip(gl, LISTS);
  const block = gl.createBuffer();
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, block);
  gl.bufferData(gl.UNIFORM_BUFFER, BLOCK, gl.STATIC_DRAW);
  const own = gl.getUniformBlockIndex(program, "Mountains");
  if (own !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, own, 0);
  const done = [0, 1, 2].map(() => flat(gl.RGBA8, WIDE, HIGH));
  const wide = WIDE / STRIPS;
  for (const strip of strips) {
    const began = performance.now();
    onto(done);
    gl.viewport(strip * wide, 0, wide, HIGH);
    use(program, strip, listed);
    await drawn();
    say(
      `PAINTED ${secs(performance.now() - began)} strip ${strip} of ${STRIPS}`,
    );
  }
  if (gl.getError() !== 0) throw new Error("WebGL complains.");
  return done;
}

function bytesOf(
  pictures: readonly WebGLTexture[],
  strips: readonly number[],
): Uint8Array {
  const each = (WIDE / STRIPS) * HIGH * 4;
  const all = new Uint8Array(each * strips.length * pictures.length);
  let at = 0;
  for (const picture of pictures) {
    onto([picture]);
    for (const strip of strips) {
      gl.readPixels(
        (strip * WIDE) / STRIPS,
        0,
        WIDE / STRIPS,
        HIGH,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        all,
        at,
      );
      at += each;
    }
  }
  return all;
}

async function main(): Promise<string> {
  const told = gl.getExtension("WEBGL_debug_renderer_info");
  say(
    `drawn by ${gl.getParameter(told?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)}`,
  );
  const way = asked.get("way") as Way;
  const strips = (asked.get("strips") ?? "0,5,10").split(",").map(Number);
  await compiled(LIMB_TEXT);
  const bytes = bytesOf(await painted(way, strips), strips);
  let sum = 2166136261;
  for (const byte of bytes) sum = Math.imul(sum ^ byte, 16777619);
  say(`SUM ${(sum >>> 0).toString(16)} of ${bytes.length} bytes, ${way}`);
  if (asked.has("beside")) {
    const was = bytesOf(await painted("picture-own-text", strips), strips);
    let [other, most] = [0, 0];
    for (const [i, byte] of was.entries()) {
      const off = Math.abs(byte - (bytes[i] ?? 0));
      if (off > 0) other++;
      most = Math.max(most, off);
    }
    say(
      `BESIDE picture-own-text: ${other} of ${was.length} bytes differ, by ${most} at most, ${way}`,
    );
  }
  if (asked.has("keep")) {
    (window as unknown as { kept: Uint8Array }).kept = bytes;
  }
  return "done";
}
(window as unknown as { trial: Promise<string> }).trial = main();
