// Light as a painter decides it: one value from 0, the deepest shade, to 1, full light.

import type { Stage } from "./stage.ts";

export const valueText = ({ toEye }: Stage): string => /* glsl */ `
uniform float uAmb, uFill;
// Whether it is ground, and whether it is a mark. Leaves and petals keep their own light, and a bare surface lies a little deeper than the marks on it.
float gTurf = 1., gMark = 0.;

// Eyes grow used to the shade they stand in, so near by it is a little lighter there.
float nearShade(vec3 p, float pl) {
  float d = ${toEye};
  return d < 30. ? smoothstep(30., 8., d)*smoothstep(.60, .36, pl)*(1. - gWall) : 0.;
}

// Level ground in the sun is a step deeper at one's feet, so the light gathers in the middle of the view, and a slope that faces the sun holds back from the pale end of its ramp.
float underfoot(float v, vec3 p, vec3 n, float pl) {
  float d = ${toEye};
  if (d >= 30. && (gTurf <= 0. || d >= 160.)) return v;
  float turf = gTurf*smoothstep(.7, .92, n.y);
  if (d < 30.)
    v += (.016 + .048*gMark + .08*sat(.45 - dot(n, uSun)))*(.35 + .65*(uBeam.g > 0. ? uBeam.g : 1.))
      *smoothstep(30., 8., d)*smoothstep(.60, .36, pl)*(1. - gWall);
  return turf > 0.
    ? v - turf*((d < 30. ? (.09 - .05*gMark)*smoothstep(30., 8., d)*smoothstep(.60, .80, pl) : 0.)
      + .55*max(v - .66, 0.)*smoothstep(160., 70., d))
    : v;
}

float value(vec3 p, vec3 n, float ao, float pl) {
  float k = sat(mix(dot(n, uSun), .12 + .48*n.y, handover())*.66 + (uFill > 0. ? uFill : 0.34));
  gBounce = sat(pl*1.15 - .18)*(1. - .75*abs(n.y))*ao*(1. - uDull);
  return underfoot(
    (uAmb*(.72 + .28*n.y) + (1. - uAmb)*k*mix(.06, 1., mix(shade(p, n, pl), .46, uDull)))*mix(.5, 1., ao),
    p, n, pl);
}

// The ground drifts slowly between lighter and darker. In shade its dark side would reach the end of the ramp, so it drifts less far down than up, and shade on grass stays a deep cool green.
float level(vec3 n) {
  return smoothstep(.7, .92, n.y);
}

float above(float v, float low) {
  return .5*(v + low + sqrt((v - low)*(v - low) + .004));
}

float drift(float tone, vec3 n) {
  return mix(tone, above(tone, -.09) - .01, level(n));
}

float turfed(float v, vec3 n) {
  return mix(v, above(v, .13), level(n));
}

float upright(vec3 n) {
  return smoothstep(.6, .25, abs(n.y));
}

float value(vec3 p, vec3 n, float ao) {
  gWall = upright(n);
  return value(p, n, ao, pool(p));
}
`;
