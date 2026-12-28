// The one painter of this world. He paints what one will see on a canvas that hangs
// over an opening: the first view in his room while the world loads, and every place
// somebody goes to from the map or a board. He looks at a small picture of the place
// and decides everything else himself.

import BrushWorker from "./brush/worker.ts?worker";
import type {
  FromPainter,
  PaintOrder,
  ToPainter,
  Told,
} from "./brush/serve.ts";
import type { Size } from "./brush/sheet.ts";
import type { Seen } from "./seen.ts";
import type { Posed } from "./wait/portrait.ts";
import { type ReadyMap, landOf } from "./wait/ready.ts";

/** One picture that he paints. */
export interface Picture {
  /** Resolves with the first strokes. */
  readonly begun: Promise<void>;
  /** Resolves once the place is ready and the stroke in hand is finished. */
  readonly dry: Promise<void>;
}
/** Something that will be so, or fail. */
class Awaited {
  readonly promise: Promise<void>;
  resolve: () => void = () => undefined;
  reject: (reason: Error) => void = () => undefined;

  constructor() {
    this.promise = new Promise((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
    });
    // Whoever waits for it hears of a failure. Nobody has to wait.
    this.promise.catch(() => undefined);
  }
}
interface Open {
  readonly id: number;
  readonly begun: Awaited;
  readonly dry: Awaited;
}

/** What is given away with a picture and not copied. */
const listsOf = ({
  colors,
  kinds,
  distances,
  materials,
}: Seen): ArrayBuffer[] =>
  [colors, kinds, distances, materials].flatMap((list) =>
    list === undefined ? [] : [list.buffer as ArrayBuffer],
  );

export class Painter {
  /** His canvas, a layer that fills whatever it is put into. */
  readonly canvas = document.createElement("canvas");
  readonly #worker = new BrushWorker();
  #open: Open | undefined;
  #count = 0;
  /** Last size posted to the brush worker so identical height-only mobile shifts never flicker the offscreen canvas. */
  #lastSize: Size | undefined;
  /** Why he can't paint any more. */
  #lost: Error | undefined;

  constructor() {
    this.canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;object-fit:fill;pointer-events:none";
    this.#worker.addEventListener(
      "message",
      ({ data }: MessageEvent<FromPainter>) => this.#hear(data),
    );
    this.#worker.addEventListener("error", ({ message }) =>
      this.#lose(new Error(message)),
    );
    const canvas = this.canvas.transferControlToOffscreen();
    this.#send({ type: "canvas", canvas }, [canvas]);
  }

  /** The size of the canvas on the page, and the real pixels for one of the page's. */
  size(size: Size): void {
    const prev = this.#lastSize;
    if (
      prev !== undefined &&
      prev.width === size.width &&
      prev.height === size.height &&
      prev.density === size.density
    ) {
      return;
    }
    this.#lastSize = size;
    this.#send({ type: "size", size });
  }
  /** Begins a picture. Whatever he painted before is gone. */
  paint(order: PaintOrder): Picture {
    const id = ++this.#count;
    const open = { id, begun: new Awaited(), dry: new Awaited() };
    this.#open = open;
    if (this.#lost === undefined) {
      const { glow } = order;
      const given = order.is === "place" ? listsOf(order.seen) : [];
      const light = glow === undefined ? [] : [glow.picture];
      this.#send({ type: "paint", id, order }, [...given, ...light]);
    } else this.#lose(this.#lost);
    return { begun: open.begun.promise, dry: open.dry.promise };
  }
  /** Brings the land whose map he paints. `awaited` are the large things of which `portray` will bring pictures. */
  bring(map: ReadyMap, awaited: readonly string[]): void {
    if (this.#open === undefined) return;
    const { id } = this.#open;
    this.#send({ type: "map", id, map, awaited }, landOf(map));
  }
  /** Shows him a large thing of the map as it really looks, or tells him that nobody can. */
  portray(thing: string, portrait?: Posed): void {
    if (this.#open === undefined) return;
    const { id } = this.#open;
    this.#send({
      type: "portrait",
      id,
      thing,
      ...(portrait && { portrait }),
    });
  }
  /** How much of the world is loaded, that the place is ready, or that somebody is in a hurry. */
  tell(told: Told): void {
    this.#send({ type: "told", told });
  }
  /** The canvas is empty, and he waits for the next picture. */
  rest(): void {
    this.#open = undefined;
    this.#send({ type: "rest" });
  }

  #send(message: ToPainter, given: Transferable[] = []): void {
    this.#worker.postMessage(message, given);
  }
  #hear(message: FromPainter): void {
    if (message.type === "failed") this.#lose(new Error(message.reason));
    else if (message.id === this.#open?.id) this.#open[message.type].resolve();
  }
  #lose(reason: Error): void {
    this.#lost = reason;
    this.#open?.begun.reject(reason);
    this.#open?.dry.reject(reason);
  }
}
