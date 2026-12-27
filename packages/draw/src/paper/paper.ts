// The finished sheet. Paint of nearly one color melts together while every real edge
// stays, lights glow, cool darks are deepened, and then come pigment and the tooth of
// the paper.

import { Program } from "../gl/program.ts";
import { VERSION } from "../light/text/index.ts";

const VERTEX = /* glsl */ `${VERSION}
out vec2 u;
void main() {
  vec2 p = vec2((gl_VertexID & 1)*4 - 1, (gl_VertexID >> 1)*4 - 1);
  u = p*.5 + .5;
  gl_Position = vec4(p, 0., 1.);
}
`;

/** The light and dark of paint on paper, for one color. */
export const TONED = /* glsl */ `
vec3 toned(vec3 c) {
  float l = dot(c, vec3(.3, .59, .11));
  vec3 k = clamp(c, 0., 1.);
  c = mix(c, k*k*(3. - 2.*k), .50);
  c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1.05);
  c -= vec3(.042, .016, .006)*(1. - smoothstep(.05, .46, l));
  float green = clamp((c.g - max(c.r, c.b*.92))*4., 0., 1.);
  return c + vec3(-.012, -.010, .030)*green;
}
`;

const FRAGMENT = /* glsl */ `${VERSION}
uniform sampler2D uPicture, uNoise;
// The size of a pixel of the picture, and how many of them one grain of the paper takes.
uniform vec2 uTexel;
uniform float uGrain;
in vec2 u;
out vec4 fragColor;
${TONED}
float h(vec2 p) {
  vec3 q = fract(vec3(p.xyx)*.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y)*q.z);
}

vec3 melted() {
  vec2 s = uTexel*uGrain;
  vec3 o0 = texture(uPicture, u).rgb, c = o0, q;
  float W = 1., w;
  for (int i = 0; i < 4; i++) {
    vec2 d = i < 2 ? vec2(1., .35) : vec2(-.35, 1.);
    q = texture(uPicture, u + s*d*(i == 0 || i == 2 ? 1. : -1.)).rgb;
    vec3 e = abs(q - o0);
    w = .42*smoothstep(.085, .02, max(e.r, max(e.g, e.b)));
    c += q*w;
    W += w;
  }
  return c/W;
}

vec3 glowing(vec2 off, float level) {
  vec3 q = (textureLod(uPicture, u + off, level).rgb + textureLod(uPicture, u - off, level).rgb)*.5;
  return q*smoothstep(.50, 1.05, dot(q, vec3(.3, .59, .11)));
}

void main() {
  vec3 c = melted();
  vec3 bl = glowing(uTexel*9.094*vec2(1., .4), 4.) + glowing(uTexel*36.376*vec2(-.4, 1.), 6.);
  c = 1. - (1. - c)*(1. - bl*.5*vec3(.21, .18, .10));
  float l = dot(c, vec3(.3, .59, .11));
  c = toned(c);
  // The grain is as wide as it is high, whatever shape the sheet has.
  vec2 a = u*vec2(uTexel.y/uTexel.x, 1.)*1.05, px = floor(u/uTexel/uGrain);
  float m = (texture(uNoise, a*2.1).g - .5)*.050 + (texture(uNoise, a*7.3 + .37).b - .5)*.040;
  float g = (h(px) - .5)*.024 + (h(floor(px*.5) + 7.) - .5)*.016;
  c *= 1. + (m + g)*mix(1., .55, smoothstep(.5, .8, l));
  fragColor = vec4(c, 1.);
}
`;

/** So many rows of grains lie on a sheet, however finely it is drawn. */
const ROWS = 1038;

/** What a picture is brought to. */
export interface Sheet {
  /** The screen where it is null. */
  readonly target: WebGLFramebuffer | null;
  readonly width: number;
  readonly height: number;
  /** Finishes only so many of its rows, counted from below. */
  readonly strip?: { readonly low: number; readonly high: number };
}

export class Paper {
  readonly program: Program;
  readonly #gl: WebGL2RenderingContext;

  constructor(gl: WebGL2RenderingContext) {
    this.#gl = gl;
    this.program = new Program(gl, {
      label: "the paper",
      vertex: VERTEX,
      fragment: FRAGMENT,
    });
  }

  /** Brings a developed film of the same size to a sheet. It leaves the sheet bound. */
  bring(picture: WebGLTexture, { target, width, height, strip }: Sheet): void {
    const gl = this.#gl;
    const { program } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    program.use({
      uTexel: [1 / width, 1 / height],
      uGrain: Number((height / ROWS).toFixed(3)),
    });
    program.bind("uPicture", gl.TEXTURE_2D, picture);
    if (strip) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, strip.low, width, strip.high);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.DEPTH_TEST);
  }

  drop(): void {
    this.program.drop();
  }
}
