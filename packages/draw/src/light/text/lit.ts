// The one way a mark is colored. It is worked out once for a mark and not for each of
// its pixels, so the distance to the eye is kept for all who ask.

export const LIT = /* glsl */ `
uniform float uSteps, uGouache;

// Holes in a crown, fixed along the sun's own direction. The shadow of a crown is cut by leafHole and the crown itself is lit by gapAt, so leaves, wall, path and flowers are all dappled by the same crown.
vec2 alongSun(vec3 p) {
  return p.xz - uSun.xz/uSun.y*p.y;
}

bool leafHole(vec3 p, float gap) {
  vec2 q = alongSun(p);
  return gap > 0.
    && texture(uNoise, q*.15).b*.6 + texture(uNoise, q*.09 + .4).g*.4 > gap;
}

float gapAt(vec3 p) {
  return .27*mix(smoothstep(.36, .72, texture(uNoise, alongSun(p)*.055 + .27).r), .5, handover()) - .05;
}

// A brush holds one mixed color at a time, so values lean toward a few steps without ever snapping to them.
float gouache(float v) {
  float s = v*uSteps - .5;
  float stepped = (floor(s) + .5 + smoothstep(.18, .82, fract(s)))/uSteps;
  return mix(v, stepped, uGouache);
}

// Sun coming through a leaf from behind, warm and yellow-green. From beneath a crown the leaves glow too, in the same places where the crown lets the sun down to the ground. What asks the shadow or the noise is asked last, and only where it could still matter.
vec3 through(vec3 c, vec3 p, vec3 n, float k, float pl) {
  if (k <= 0.) return c;
  vec3 E = gEyeE;
  float back = sat(.35 - dot(n, uSun)*.8);
  float under = sat(E.y*1.6 - .2)*sat(.55 + dot(E, uSun)*.6);
  if (back <= 0. && under <= 0.) return c;
  if (back > 0.) back *= shade(p, uSun*.3, pl);
  if (under > 0.) {
    vec2 q = alongSun(p);
    float open = smoothstep(.38, .60,
      texture(uNoise, q*.055 + .27).r*.5 + texture(uNoise, q*.13 + .1).b*.5);
    under *= (.2 + .8*open);
  }
  // A crown in flower glows in its own pink.
  float petal = k > .2 ? sat(max((c.r - c.g)*8., (min(c.r, c.b) - c.g)*25. + .5)) : 0.;
  return c + k*(1. - .8*uDull)*(1. - handover())
    *(back*.95*(1. - .75*smoothstep(.40, .72, c.g)) + under*8.*(1. - petal*smoothstep(.45, .85, c.g)))
    *mix(vec3(.25, .27, .06), c*vec3(.34, .27, .29), petal)*beam()*(.35 + c.g);
}

// The masses of a crown are painted with their lit side toward the sun at noon. When the light comes from elsewhere the lit side goes with it.
float faces(vec3 n, vec3 s) {
  return smoothstep(-.55, .9, dot(n, normalize(s + vec3(0., .55, 0.))));
}

float turned(vec3 n) {
  return .17*(faces(n, uSun) - faces(n, vec3(-0.5753, 0.6348, 0.5158)))*(1. - handover());
}

// own: 0 takes the cast shade, 1 is a crown that shades itself by tone and takes only the light of the clouds. thru: how much sun comes through it.
vec3 lit(vec3 p, vec3 n, float row, float tone, float ao, float own, float thru) {
  gEyeE = p - uEye;
  gEyeD = length(gEyeE);
  gEyeE /= max(gEyeD, 1e-5);
  gWall = thru > 0. ? 0. : upright(n)*(1. - own);
  gTurf = thru > 0. ? 0. : 1. - own;
  gMark = 1.;
  // In shade near the eye marks stand farther apart in value.
  float pl = pool(p), near = nearShade(p, pl)*(1. - own);
  float v = mix(value(p, n, ao, pl), mix(.28, .47, pl), own) + own*turned(n)
    + mix(tone, drift(tone, n), gTurf)*(1. + .45*near) + .015*near;
  v = .5*(v + .075 + sqrt((v - .075)*(v - .075) + .006));
  v = mix(v, turfed(v, n), gTurf);
  vec3 c = ramp(row, gouache(v));
  float ev = evening();
  if (ev > 0.) {
    // From late sun until the last of the afterglow the lightest marks take the color of the sky.
    c = mix(c, c*(.55 + uGlow.rgb*.62) + uGlow.rgb*.10,
      .9*ev*smoothstep(.30, .58, v)*smoothstep(.15, .65, n.y));
    if (ev > .01 && own < .5 && thru <= 0.) {
      // Grass seen against a low sun burns at its tips.
      c += uGlow.rgb*uGlow.rgb*vec3(1., .95, .6)*ev*.42*smoothstep(.34, .62, pl)
        *pow(max(dot(gEyeE, normalize(uSun*vec3(1., .5, 1.))), 0.), 5.)
        *smoothstep(.22, .55, v)*smoothstep(-.12, .10, tone + .04)*(1. - uDull);
    }
  }
  return airy(through(c, p, n, thru, pl), p);
}
`;
