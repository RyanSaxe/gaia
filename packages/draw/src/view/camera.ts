// Where a picture is seen from, as the numbers that shaders and culling need.

import type { Vec3 } from "@gaia/numbers";

/** Where somebody looks from. Turned by nothing it looks toward -z. */
export interface Eye {
  readonly at: Vec3;
  readonly yaw: number;
  readonly pitch: number;
  readonly roll?: number;
}

export interface Lens {
  /** The angle from the lower edge of the picture to the upper one, in radians. */
  readonly upright: number;
  /** In meters. Past `far` nothing is looked for. */
  readonly near: number;
  readonly far: number;
  /** In pixels of the film. */
  readonly width: number;
  readonly height: number;
  /** Pixels of the film for each CSS pixel. */
  readonly fine: number;
}

/** A rectangle of a picture, in pixels from its upper left. */
export interface Opening {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Camera {
  readonly eye: Eye;
  /** What the whole picture is seen through, also where only a part of it is drawn. */
  readonly lens: Lens;
  /** What of that is drawn: all of it, or the part that was cut out. */
  readonly film: Opening;
  /** From the world to the film, column by column. */
  readonly matrix: Float32Array;
  readonly planes: Planes;
  /** Pixels of the film that one meter takes at a distance of one meter. */
  readonly pixels: number;
}

/** What bounds a view: a way in and a distance for each side, four numbers a plane. */
export type Planes = Float32Array;

/** The product of two matrices, column by column. */
export function product(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
): Float64Array {
  const made = new Float64Array(16);
  for (let i = 0; i < 16; i++) {
    const [row, column] = [i % 4, i - (i % 4)];
    for (let k = 0; k < 4; k++) {
      made[i] =
        (made[i] as number) +
        (a[row + k * 4] as number) * (b[column + k] as number);
    }
  }
  return made;
}

function fromEye({ at, yaw, pitch, roll = 0 }: Eye): number[] {
  const [a, b] = [Math.cos(pitch), Math.sin(pitch)];
  const [c, d] = [Math.cos(yaw), Math.sin(yaw)];
  const [e, f] = [Math.cos(roll), Math.sin(roll)];
  const right: Vec3 = [c * e + d * f * b, a * f, c * b * f - d * e];
  const up: Vec3 = [d * e * b - c * f, a * e, d * f + c * e * b];
  const back: Vec3 = [a * d, -b, a * c];
  const axes = [right, up, back] as const;
  const off = axes.map((v) => -(v[0] * at[0] + v[1] * at[1] + v[2] * at[2]));
  return [
    ...([0, 1, 2] as const).flatMap((k) => [...axes.map((v) => v[k]), 0]),
    ...off,
    1,
  ];
}

function through({ upright, near, far, width, height }: Lens): Float64Array {
  const made = new Float64Array(16);
  const y = 1 / Math.tan(upright / 2);
  made[0] = (y * height) / width;
  made[5] = y;
  made[10] = (far + near) / (near - far);
  made[11] = -1;
  made[14] = (2 * far * near) / (near - far);
  return made;
}

/** The sides of what a matrix brings into the picture. Its depth has to be the usual one. */
export function planesOf(matrix: ArrayLike<number>): Planes {
  const sides = [0, 1, 2].flatMap((axis) =>
    [1, -1].map((side) =>
      [0, 4, 8, 12].map(
        (k) => (matrix[3 + k] as number) + side * (matrix[axis + k] as number),
      ),
    ),
  );
  return Float32Array.from(
    sides.flatMap(([x = 0, y = 0, z = 0, d = 0]) => {
      const long = Math.hypot(x, y, z) || 1;
      return [x / long, y / long, z / long, d / long];
    }),
  );
}

/** Whether any of a ball may be in the picture. */
export function isInside(
  planes: Planes,
  x: number,
  y: number,
  z: number,
  radius: number,
): boolean {
  for (let i = 0; i < planes.length; i += 4) {
    const off =
      (planes[i] as number) * x +
      (planes[i + 1] as number) * y +
      (planes[i + 2] as number) * z +
      (planes[i + 3] as number);
    if (off < -radius) return false;
  }
  return true;
}

/** `isTurned` is what the film says about its depth. */
export function cameraOf(eye: Eye, lens: Lens, isTurned: boolean): Camera {
  const usual = product(through(lens), fromEye(eye));
  const matrix = Float32Array.from(usual);
  if (isTurned) {
    // The depth of a place becomes near / distance.
    matrix[2] = 0;
    matrix[6] = 0;
    matrix[10] = 0;
    matrix[14] = lens.near;
  }
  return {
    eye,
    lens,
    film: { x: 0, y: 0, width: lens.width, height: lens.height },
    matrix,
    planes: planesOf(usual),
    pixels: lens.height / 2 / Math.tan(lens.upright / 2),
  };
}

/** Numbers of `Planes` for the four sides of a picture. After them come the near and the far end. */
const SIDES = 16;

/**
 * The camera for a part of its picture alone. Every pixel shows what it shows in the
 * whole picture, so parts that lie side by side make up the whole again. The chip
 * chooses for squares of two pixels how fine it reads a brush, so whoever puts parts
 * together lets each begin at an even pixel, counted from the left and from below.
 */
export function cutOut(
  camera: Camera,
  { x, y, width, height }: Opening,
): Camera {
  const { film, matrix: whole } = camera;
  const [wide, high] = [film.width / width, film.height / height];
  const right = (film.width - 2 * x) / width - 1;
  const up = 1 - (film.height - 2 * y) / height;
  const matrix = Float32Array.from(whole);
  for (let k = 0; k < 16; k += 4) {
    const deep = whole[k + 3] as number;
    matrix[k] = wide * (whole[k] as number) + right * deep;
    matrix[k + 1] = high * (whole[k + 1] as number) + up * deep;
  }
  const planes = Float32Array.from(camera.planes);
  planes.set(planesOf(matrix).subarray(0, SIDES));
  return {
    ...camera,
    film: { x: film.x + x, y: film.y + y, width, height },
    matrix,
    planes,
  };
}
