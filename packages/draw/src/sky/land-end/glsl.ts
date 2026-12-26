// Numbers from TypeScript as constants of a shader.

export function num(x: number): string {
  const digits = x.toFixed(5).replace(/0+$/, "");
  return digits.endsWith(".") ? `${digits}0` : digits;
}

const vec = (of: readonly number[]): string =>
  `vec${of.length}(${of.map(num).join(", ")})`;

export const vec2 = (x: number, y: number): string => vec([x, y]);

type Rows<Row extends readonly number[]> = readonly Row[];

const list = (
  type: string,
  name: string,
  rows: Rows<readonly number[]>,
): string =>
  `const ${type} ${name}[${rows.length}] = ${type}[${rows.length}](${rows.map(vec).join(", ")});\n`;

export const listOf2 = (
  name: string,
  rows: Rows<readonly [number, number]>,
): string => list("vec2", name, rows);

export const listOf4 = (
  name: string,
  rows: Rows<readonly [number, number, number, number]>,
): string => list("vec4", name, rows);
