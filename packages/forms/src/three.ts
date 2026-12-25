// The one door to three.js, and only to its maths. Forms reckon with the same
// turns and matrices as the page that draws them. Nothing that draws may pass
// here: the linter holds this file to the names below, and every other file to
// this one.

export { CatmullRomCurve3, Matrix3, Matrix4, Quaternion, Vector3 } from "three";
