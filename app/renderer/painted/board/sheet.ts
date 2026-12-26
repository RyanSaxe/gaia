// Small helpers for elements and canvases of the page.

export type Context = CanvasRenderingContext2D;
export interface Sheet {
  readonly canvas: HTMLCanvasElement;
  readonly g: Context;
}

export function contextOf(canvas: HTMLCanvasElement): Context {
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("A canvas gave nothing to draw on.");
  return context;
}

/** Real pixels for one of the page. A page that is made smaller still gets whole ones. */
export const density = (): number => Math.max(1, devicePixelRatio);

/** A canvas of a size in pixels of the page, `dense` real ones for each. */
export function sheetOf(width: number, height: number, dense = 1): Sheet {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * dense);
  canvas.height = Math.ceil(height * dense);
  const g = contextOf(canvas);
  g.scale(dense, dense);
  Object.assign(canvas.style, {
    width: `${canvas.width / dense}px`,
    height: `${canvas.height / dense}px`,
  });
  return { canvas, g };
}

export function add<K extends keyof HTMLElementTagNameMap>(
  parent: Element | DocumentFragment,
  tag: K,
  name = "",
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (name !== "") element.className = name;
  parent.append(element);
  return element;
}

/** Sets lengths of an element's style in pixels of the page. */
export function place(
  element: HTMLElement,
  lengths: Readonly<
    Partial<
      Record<"left" | "top" | "right" | "bottom" | "width" | "height", number>
    >
  >,
): void {
  for (const [name, length] of Object.entries(lengths)) {
    element.style.setProperty(name, `${length}px`);
  }
}

/** Red, green and blue of a color such as #efe7d4. */
export const channelsOf = (color: string): [number, number, number] =>
  [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
