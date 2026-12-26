// The eye from which the map is painted: where a spot of the land lies in the
// picture, and which ground lies under a spot of the picture.

/** Where an eye is and how it looks. `lens` is its upright angle in radians. */
export interface Eye {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly lens: number;
}
/** How high the land lies. Under water this is less than 0. */
export type HeightAt = (x: number, z: number) => number;

/** A spot of the picture, from 0 to 1 from the upper left. */
export interface Seen {
  readonly u: number;
  readonly v: number;
  /** Meters ahead of the eye. Behind it this is less than 0. */
  readonly deep: number;
  /** The share of the picture's height that one meter takes there. */
  readonly meter: number;
}

/** Gives for a place in meters where it lies in a picture of this form, width by height. */
export function projection(
  { x, y, z, yaw, pitch, lens }: Eye,
  form: number,
): (x: number, y: number, z: number) => Seen {
  const [cosYaw, sinYaw] = [Math.cos(yaw), Math.sin(yaw)];
  const [cosPitch, sinPitch] = [Math.cos(pitch), Math.sin(pitch)];
  const focus = 1 / Math.tan(lens / 2);
  return (toX, toY, toZ) => {
    const [dx, dy, dz] = [toX - x, toY - y, toZ - z];
    const right = dx * cosYaw - dz * sinYaw;
    const ahead = -(dx * sinYaw + dz * cosYaw);
    const deep = ahead * cosPitch + dy * sinPitch;
    const up = -ahead * sinPitch + dy * cosPitch;
    return {
      u: 0.5 + ((right / deep) * focus) / form / 2,
      v: 0.5 - ((up / deep) * focus) / 2,
      deep,
      meter: focus / deep / 2,
    };
  };
}

export interface GroundSpot {
  readonly x: number;
  readonly z: number;
  /** Meters from the eye. */
  readonly far: number;
}

/** Meters beyond which a ray meets nothing, and over the land from where on one that climbs never comes down. */
const REACH = 6000;
const OVER = 300;

/** The way from an eye through a spot of its picture, one meter long. */
function rayThrough(
  { yaw, pitch, lens }: Eye,
  form: number,
  u: number,
  v: number,
): readonly [x: number, y: number, z: number] {
  const focus = 1 / Math.tan(lens / 2);
  const right = ((u * 2 - 1) * form) / focus;
  const up = (1 - v * 2) / focus;
  const long = Math.hypot(1, right, up);
  const [cosYaw, sinYaw] = [Math.cos(yaw), Math.sin(yaw)];
  const [cosPitch, sinPitch] = [Math.cos(pitch), Math.sin(pitch)];
  const ahead = (cosPitch - up * sinPitch) / long;
  return [
    (right / long) * cosYaw - ahead * sinYaw,
    (sinPitch + up * cosPitch) / long,
    (-right / long) * sinYaw - ahead * cosYaw,
  ];
}

/** The ground or the water under a spot of the picture, or undefined for the sky. */
export function groundUnder(
  eye: Eye,
  form: number,
  [u, v]: readonly [number, number],
  height: HeightAt,
): GroundSpot | undefined {
  const [dx, dy, dz] = rayThrough(eye, form, u, v);
  /** How far the ray is over the ground after some meters. */
  const over = (far: number): number =>
    eye.y + dy * far - Math.max(height(eye.x + dx * far, eye.z + dz * far), 0);
  let was = 0;
  let far = 5;
  while (far < REACH) {
    const above = over(far);
    if (above <= 0) {
      let [low, high] = [was, far];
      for (let i = 0; i < 12; i++) {
        const middle = (low + high) / 2;
        if (over(middle) > 0) low = middle;
        else high = middle;
      }
      return { x: eye.x + dx * high, z: eye.z + dz * high, far: high };
    }
    if (dy >= 0 && above > OVER) return undefined;
    was = far;
    far += Math.max(1, above * 0.45);
  }
  return undefined;
}
