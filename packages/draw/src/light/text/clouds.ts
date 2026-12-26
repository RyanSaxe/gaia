// The value plan of open country: clouds stand over the land, about half of it lies in
// cool deep shade, and between them are broad clear pools of sun.

import type { Stage } from "./stage.ts";

/** How many homes near the eye have the sun on them at a time. */
export const GLADES = 4;

export const cloudsText = ({ toEye }: Stage): string => /* glsl */ `
uniform sampler2D uCloudTex;
uniform vec4 uCloudInfo;
uniform vec4 uGlade[${GLADES}], uGladeW;
// 1 on an upright wall, where the light turns over a broad soft passage, because plaster shows every blotch.
float gWall = 0.;

// 1 while the sun has gone and the moon has not come. No side is the lit side then.
float handover() {
  return smoothstep(.72, 1., uDull);
}

// 1 at dusk and at dawn, 0 by day and by night.
float evening() {
  return uGlow.a > 0. && uBeam.g > 0. ? sat((1. - uBeam.b)*1.7)*smoothstep(.10, 1., uBeam.r) : 0.;
}

// The light at a place of the ground, so many meters from the eye. The shade of the clouds is worked out once for the whole land and read here.
float clouds(vec2 g, float d) {
  float l = .72;
  if (d < 420.) {
    vec3 cl = textureLod(uCloudTex, (g - uCloudInfo.xy)*uCloudInfo.z + .5, 0.).rgb;
    l = cl.r;
    if (d < 34.) {
      vec4 f = textureLod(uNoise, g*vec2(.031, .043) + .7, 2.);
      // A few soft flecks of sun, which stand still on the land and are gone before their repeats could be seen.
      l = max(l, mix(l, .70, smoothstep(.48, .66, f.b*.5 + f.g*.5)*smoothstep(.38, .58, f.r)*smoothstep(34., 14., d)));
    }
    // Far hills are one quiet green.
    l = mix(l, .72, smoothstep(90., 420., d));
    if (d < 130.) {
      // The sun finds every home that a person comes near.
      vec2 n = cl.gb - .5;
      float home = 0.;
      for (int i = 0; i < ${GLADES}; i++)
        if (uGladeW[i] > 0.)
          home = max(home, (1. - smoothstep(.75, 1.5, length((g - uGlade[i].xy)/uGlade[i].zw) + n.x*.5))*uGladeW[i]);
      l = max(l, home*(.80 + .3*n.y));
    }
  }
  // A low sun shines in under the clouds.
  l = mix(l, max(l, .72), .55*evening());
  return mix(mix(l, max(l, .80), .8*gWall), .62, handover());
}

float pool(vec3 p) {
  vec2 g = p.xz - uSun.xz/uSun.y*p.y*.3;
  return clouds(g, ${toEye});
}
`;
