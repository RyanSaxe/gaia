// The forms that a mark is drawn in, and what its vertex shader hands to the shader of
// its pixels. Both kinds of marks, plain ones and those of shared parts, end alike.

/**
 * `quad` draws a mark by its four corners. `point` draws a small one by a single
 * vertex, turned within a square that the chip paints without knowing its corners.
 * `cast` leaves its shadow.
 */
export type Form = "quad" | "point" | "cast";

/** How a bag of marks is painted. */
export interface Touch {
  readonly form: Form;
  /** A wash that lets what is under it through. */
  readonly isSoft?: boolean;
  /** A blade grows darker toward its root, any other mark from one side to the other. */
  readonly isBlade?: boolean;
}

/** Leaves a mark out: all its corners lie in one place out of view. */
export const GONE = "{ gl_Position = vec4(2., 2., 2., 1.); return; }";

/** A color and a brush shape in two words, and the numbers a mark has for all its pixels, so that nothing has to be blended between its corners. */
const PACKED_COLOR = /* glsl */ `
  uvec3 c8 = uvec3(clamp(color, 0., 8.)*131071.875 + .5);
  uint low = c8.r|(c8.g<<20u), high = (c8.g>>12u)|(c8.b<<8u)|((uint(shape + .5)&15u)<<28u);`;

const POINT = /* glsl */ `
uniform vec2 uHalfView;
// The two half sides of a mark as they are seen. One that is seen from its edge would be thinner than a pixel and break into dots, so it stays half a pixel wide.
float seenAcross(inout vec2 s, inout vec2 t) {
  float ss = dot(s, s), tt = dot(t, t), span = s.x*t.y - s.y*t.x, size = sqrt(max(max(ss, tt), 1e-8));
  if (abs(span) >= .5*size) return span;
  float shows = max(abs(span), 1e-4*size)/(.5*size), way = span < 0. ? -.5 : .5;
  vec2 along = (ss > tt ? s : t)/size, across = vec2(-along.y, along.x);
  if (ss > tt) {
    t = along*dot(t, along)*shows + across*way;
    s = along*size*shows;
  } else {
    s = along*dot(s, along)*shows - across*way;
    t = along*size*shows;
  }
  return s.x*t.y - s.y*t.x;
}
`;

/** What goes from corner to pixel. */
export function outputsOf({ form, isSoft = false }: Touch): string {
  if (form === "cast") return "out vec2 vT;";
  const soft = isSoft ? "out vec3 vC;\nout float vR, vF;" : "";
  if (form === "point") {
    const own = isSoft ? "flat out float vWide;" : "flat out uvec3 vCW;";
    return `flat out vec4 vInv;\n${own}\n${soft}${POINT}`;
  }
  return isSoft
    ? `out vec2 vQ;\n${soft}`
    : "out vec2 vT, vQ;\nflat out uvec4 vP;";
}

/** The number of the mark within a draw, and which corner of it this is. */
export const cornersOf = ({ form }: Touch): string =>
  form === "point"
    ? /* glsl */ `
  gl_PointSize = 0.0;
  int number = gl_VertexID;`
    : /* glsl */ `
  int number = gl_VertexID>>2;
  int cornerId = gl_VertexID&3;
  vec2 aCorner = vec2((cornerId&1) != 0 ? 1.0 : -1.0, (cornerId&2) != 0 ? 1.0 : -1.0);`;

/** Where on the sheet of brushes the corner of a mark lies. */
const ON_SHEET = /* glsl */ `
  vT = (vec2(mod(shape, 4.), floor(shape/4.)) + .004 + .992*(aCorner*vec2(1., -1.)*.5 + .5))*vec2(.25, .25);`;

const quadEnd = (isSoft: boolean): string => /* glsl */ `
  vec3 q = p + (T*aCorner.x*wW + B*aCorner.y*hW)*sc + E*(lift*scInst);
  vQ = aCorner;
  gl_Position = uViewProj*vec4(q, 1.);${
    isSoft
      ? ""
      : `${ON_SHEET}${PACKED_COLOR}
  vP = uvec4(low, high, floatBitsToUint(seed), floatBitsToUint(2.0*px*sc*uCssPerPx));`
  }`;

/** `vInv` takes a pixel of the square back to where it lies on the mark. */
const pointEnd = (isSoft: boolean): string => /* glsl */ `
  vec3 q = p + E*(lift*scInst);
  vec4 cP = uViewProj*vec4(q, 1.), aP = uViewProj*vec4(T*wW*sc, 0.), bP = uViewProj*vec4(B*hW*sc, 0.);
  vec2 sP = (aP.xy - cP.xy/cP.w*aP.w)/cP.w*uHalfView, tP = (bP.xy - cP.xy/cP.w*bP.w)/cP.w*uHalfView;
  float detP = seenAcross(sP, tP);
  vInv = vec4(tP.y, -tP.x, -sP.y, sP.x)/detP;
  ${isSoft ? "" : "float "}vWide = 2.*max(abs(sP.x) + abs(tP.x), abs(sP.y) + abs(tP.y)) + 1.;
  gl_PointSize = vWide;
  gl_Position = cP;${
    isSoft
      ? ""
      : `${PACKED_COLOR}
  vCW = uvec3(floatBitsToUint(vWide), low, high);`
  }`;

const CAST_END = /* glsl */ `
  vec3 q = p + (T*aCorner.x*wW + B*aCorner.y*hW)*sc + E*(lift*scInst);${ON_SHEET}
  gl_Position = uViewProj*vec4(q, 1.);`;

/**
 * The end of both vertex shaders. The mark lies at `p`, its half sides `wW` and `hW`
 * run along `T` and `B` and are drawn `sc` times as long, and it is lifted toward the
 * eye along `E`. It wants its `color`, or `vC` where it is soft, `shape` and `seed`.
 */
export function endOf({ form, isSoft = false }: Touch): string {
  if (form === "cast") return CAST_END;
  return form === "point" ? pointEnd(isSoft) : quadEnd(isSoft);
}
