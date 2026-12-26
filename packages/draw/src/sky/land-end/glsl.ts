// Numbers from TypeScript as constants of a shader.

export function num(x: number): string {
  const digits = x.toFixed(5).replace(/0+$/, "");
  return digits.endsWith(".") ? `${digits}0` : digits;
}

export const vec2 = (x: number, y: number): string =>
  `vec2(${num(x)}, ${num(y)})`;
