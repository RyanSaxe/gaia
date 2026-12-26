// The page draws with three.js, and paint is laid on a body before it is drawn. So
// each body has to be three.js's own, corner for corner.

import {
  type Surface,
  boxOf,
  coneOf,
  cylinderOf,
  discOf,
  planeOf,
  sphereOf,
  torusOf,
  turnedOf,
} from "@gaia/forms";
import {
  BoxGeometry,
  type BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  LatheGeometry,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";

const OUTLINE = [
  [0.2, 0],
  [0.5, 0.3],
  [0.4, 0.9],
  [0, 1],
] as const;

const numbersOf = (g: BufferGeometry): unknown => ({
  positions: g.attributes.position?.array,
  normals: g.attributes.normal?.array,
  index: [...(g.index?.array ?? [])],
});
const mine = ({ positions, normals, index }: Surface): unknown => ({
  positions,
  normals,
  index: [...index],
});

const PAIRS: readonly (readonly [string, Surface, BufferGeometry])[] = [
  ["box", boxOf(1, 2, 3), new BoxGeometry(1, 2, 3)],
  ["cut box", boxOf(1, 2, 3, 3, 2, 4), new BoxGeometry(1, 2, 3, 3, 2, 4)],
  ["box without height", boxOf(1, 0, 3), new BoxGeometry(1, 0, 3)],
  ["plane", planeOf(2, 0.7, 6, 4), new PlaneGeometry(2, 0.7, 6, 4)],
  ["disc", discOf(0.31, 18), new CircleGeometry(0.31, 18)],
  ["cone", coneOf(0.15, 0.4, 9), new ConeGeometry(0.15, 0.4, 9)],
  [
    "cylinder",
    cylinderOf(0.2, 0.3, 1.1, 10, 3),
    new CylinderGeometry(0.2, 0.3, 1.1, 10, 3),
  ],
  [
    "open cylinder",
    cylinderOf(0.2, 0.2, 1, 8, 1, true),
    new CylinderGeometry(0.2, 0.2, 1, 8, 1, true),
  ],
  ["sphere", sphereOf(0.7, 12, 8), new SphereGeometry(0.7, 12, 8)],
  ["half ring", torusOf(1, 0.2, 6, 14, 3), new TorusGeometry(1, 0.2, 6, 14, 3)],
  [
    "turned body",
    turnedOf(OUTLINE, 14),
    new LatheGeometry(
      OUTLINE.map(([x, y]) => new Vector2(x, y)),
      14,
    ),
  ],
];

describe("simple bodies", () => {
  it.each(PAIRS)("are three.js's own, corner for corner: %s", (_, own, its) => {
    expect(mine(own)).toEqual(numbersOf(its));
  });

  it("are moved and lit as three.js does it", () => {
    const matrix = new Matrix4().compose(
      new Vector3(0.3, -2, 5),
      new Quaternion().setFromAxisAngle(new Vector3(0.6, 0.8, 0), 1.1),
      new Vector3(1.3, 0.7, 2),
    );
    const its = new CylinderGeometry(0.2, 0.3, 1.1, 10, 3).applyMatrix4(matrix);
    const own = cylinderOf(0.2, 0.3, 1.1, 10, 3).under(matrix);
    expect(mine(own)).toEqual(numbersOf(its));
    its.computeVertexNormals();
    expect(mine(own.relit())).toEqual(numbersOf(its));
    const { normals, positions } = own.relit().apart();
    const loose = its.toNonIndexed().attributes;
    expect(positions).toEqual(loose.position?.array);
    expect(normals).toEqual(loose.normal?.array);
  });
});
