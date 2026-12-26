// Whether something lies behind what was drawn into the pyramid of depths
// (`Drawn.hide`), so that a vertex shader can leave it out. `uOccInfo` holds the size of
// its finest level, the number of its coarsest one, and how depth runs: -1 with 1 at
// the near plane, 1 with the usual one, 0 while there is no pyramid.

/** Wants `uViewProj` and `uEye`. */
export const HIDDEN = /* glsl */ `
uniform highp sampler2D uOccPyr;
uniform vec4 uOccInfo;
bool occHidden(vec3 center, float radius) {
  if (uOccInfo.w == 0.0) return false;
  vec3 toEye = uEye - center;
  float dist = length(toEye);
  if (dist <= radius + 2.5) return false;
  vec4 c = uViewProj*vec4(center, 1.0);
  if (c.w <= radius + 1.5) return false;
  // Its nearest point, so that nothing hides itself.
  vec3 nearP = center + (toEye/dist)*(radius*1.15 + 0.25);
  vec4 nc = uViewProj*vec4(nearP, 1.0);
  if (nc.w <= 0.1) return false;
  float nearZ = uOccInfo.w < 0.0 ? (nc.z/nc.w) : ((nc.z/nc.w)*0.5 + 0.5);
  float p00 = length(vec3(uViewProj[0][0], uViewProj[1][0], uViewProj[2][0]));
  float p11 = length(vec3(uViewProj[0][1], uViewProj[1][1], uViewProj[2][1]));
  float invW = 1.0/max(0.5, c.w - radius);
  float rx = (radius*1.15*p00)*invW;
  float ry = (radius*1.15*p11)*invW;
  float ndcX = c.x/c.w, ndcY = c.y/c.w;
  float x0 = max(0.0, ((ndcX - rx)*0.5 + 0.5)*uOccInfo.x - 1.0);
  float x1 = min(uOccInfo.x, ((ndcX + rx)*0.5 + 0.5)*uOccInfo.x + 1.0);
  float y0 = max(0.0, ((ndcY - ry)*0.5 + 0.5)*uOccInfo.y - 1.0);
  float y1 = min(uOccInfo.y, ((ndcY + ry)*0.5 + 0.5)*uOccInfo.y + 1.0);
  if (x1 <= x0 || y1 <= y0) return false;
  // The level of the pyramid at which four texels cover it.
  float span = max(x1 - x0, y1 - y0);
  float rawMip = ceil(log2(max(1.0, span)));
  if (rawMip > uOccInfo.z) return false;
  int mip = int(rawMip);
  ivec2 mSize = textureSize(uOccPyr, mip);
  float scale = exp2(-float(mip));
  int ix0 = clamp(int(floor(x0*scale)), 0, mSize.x - 1);
  int ix1 = clamp(int(floor(x1*scale)), 0, mSize.x - 1);
  int iy0 = clamp(int(floor(y0*scale)), 0, mSize.y - 1);
  int iy1 = clamp(int(floor(y1*scale)), 0, mSize.y - 1);
  float z00 = texelFetch(uOccPyr, ivec2(ix0, iy0), mip).r;
  float z10 = texelFetch(uOccPyr, ivec2(ix1, iy0), mip).r;
  float z01 = texelFetch(uOccPyr, ivec2(ix0, iy1), mip).r;
  float z11 = texelFetch(uOccPyr, ivec2(ix1, iy1), mip).r;
  if (uOccInfo.w < 0.0) {
    float occZ = min(min(z00, z10), min(z01, z11));
    return nearZ < occZ*0.99;
  }
  float occZ = max(max(z00, z10), max(z01, z11));
  return nearZ > occZ + 0.0005;
}
`;
