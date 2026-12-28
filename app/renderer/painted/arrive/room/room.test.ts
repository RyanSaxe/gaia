import { afterEach, describe, expect, it, vi } from "vitest";
import { hangingIn } from "./form.ts";
import { type Hanging, Room } from "./room.ts";

interface FakeImage {
  src: string;
  complete: boolean;
  naturalWidth: number;
  naturalHeight: number;
  decode: () => Promise<void>;
  finish: () => void;
}

interface FakeCanvas {
  width: number;
  height: number;
  clientWidth: number;
  clientHeight: number;
  style: { cssText: string; background: string };
  drawCalls: number;
  getContext: () => {
    setTransform: () => void;
    drawImage: () => void;
    fillRect: () => void;
    clearRect: () => void;
    imageSmoothingQuality: string;
    globalCompositeOperation: string;
    fillStyle: string;
  };
  remove: () => void;
}

function makeFakeCanvas(width: number, height: number): FakeCanvas {
  const canvas: FakeCanvas = {
    width: 300,
    height: 150,
    clientWidth: width,
    clientHeight: height,
    style: { cssText: "", background: "" },
    drawCalls: 0,
    getContext: () => ({
      setTransform: (): void => {},
      drawImage: (): void => {
        canvas.drawCalls++;
      },
      fillRect: (): void => {},
      clearRect: (): void => {},
      imageSmoothingQuality: "low",
      globalCompositeOperation: "source-over",
      fillStyle: "",
    }),
    remove: (): void => {},
  };
  return canvas;
}

function installDom(
  width: number,
  height: number,
): {
  canvas: FakeCanvas;
  images: FakeImage[];
  triggerResize: (nextW: number, nextH: number) => void;
} {
  const canvas = makeFakeCanvas(width, height);
  const images: FakeImage[] = [];
  let onResize: (() => void) | undefined;

  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  vi.stubGlobal("devicePixelRatio", 2);
  vi.stubGlobal("document", {
    createElement: (tag: string) =>
      tag === "canvas"
        ? canvas
        : {
            style: { cssText: "", color: "" },
            textContent: "",
            remove: (): void => {},
          },
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        onResize = callback;
      }
      observe(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      complete = false;
      naturalWidth = 0;
      naturalHeight = 0;
      readonly #done: Promise<void>;
      #resolve!: () => void;
      constructor() {
        this.#done = new Promise<void>((resolve) => {
          this.#resolve = resolve;
        });
        images.push(this);
      }
      decode(): Promise<void> {
        return this.#done;
      }
      finish(): void {
        this.complete = true;
        this.naturalWidth = 800;
        this.naturalHeight = 1000;
        this.#resolve();
      }
    },
  );
  vi.stubGlobal("createImageBitmap", async () => ({ close: (): void => {} }));

  return {
    canvas,
    images,
    triggerResize: (nextW: number, nextH: number): void => {
      canvas.clientWidth = nextW;
      canvas.clientHeight = nextH;
      vi.stubGlobal("innerWidth", nextW);
      vi.stubGlobal("innerHeight", nextH);
      onResize?.();
    },
  };
}

describe("Room initial sizing and zero-flash readiness", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests room-tall synchronously before ResizeObserver and sets object-fit:fill", () => {
    const { canvas, images } = installDom(430, 655);
    const into = { append: (): void => {} } as unknown as HTMLElement;
    const room = new Room({ into, hour: 12 });

    expect(room.form).toBe("tall");
    expect(canvas.style.cssText).toContain("object-fit:fill");
    expect(images).toHaveLength(1);
    expect(images[0]?.src).toContain("room-tall");
    expect(room.isReady).toBe(false);

    room.leave();
  });

  it("holds glow() until room-tall finishes decoding so the painting never flashes over a bare wall", async () => {
    const { canvas, images } = installDom(393, 655);
    const into = { append: (): void => {} } as unknown as HTMLElement;
    const room = new Room({ into, hour: 12 });

    const roomImage = images[0];
    expect(roomImage?.src).toContain("room-tall");

    let glowResolved = false;
    const glowPromise = room.glow().then((glow) => {
      glowResolved = true;
      return glow;
    });
    await Promise.resolve();

    const glowImage = images[1];
    expect(glowImage?.src).toContain("glow-tall");

    // Glow asset finishes first (3.7 KB vs 37 KB room asset).
    glowImage?.finish();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(glowResolved).toBe(false);
    expect(room.isReady).toBe(false);
    expect(canvas.drawCalls).toBe(0);

    // Room asset finishes decoding -> layer draws before glow() resolves.
    roomImage?.finish();
    await glowPromise;
    expect(glowResolved).toBe(true);
    expect(room.isReady).toBe(true);
    expect(canvas.drawCalls).toBeGreaterThan(0);

    room.leave();
  });

  it("keeps portrait phone form and canvas dimensions locked across toolbar collapse", () => {
    const { images, triggerResize } = installDom(430, 655);
    const into = { append: (): void => {} } as unknown as HTMLElement;
    const room = new Room({ into, hour: 12 });
    images[0]?.finish();

    const reported: Hanging[] = [];
    room.hang((hanging) => reported.push(hanging));
    expect(room.form).toBe("tall");
    expect(reported).toHaveLength(1);

    const expectedInitial = hangingIn({ width: 430, height: 655 }, "tall", 2);
    expect(reported[0]?.y).toBe(expectedInitial.canvas.y);
    expect(reported[0]?.width).toBe(expectedInitial.canvas.width);
    expect(reported[0]?.height).toBe(expectedInitial.canvas.height);

    triggerResize(430, 740);
    expect(room.form).toBe("tall");
    expect(images).toHaveLength(1);

    const expectedExpanded = hangingIn({ width: 430, height: 740 }, "tall", 2);
    const latest = reported.at(-1);
    expect(latest?.y).toBe(expectedExpanded.canvas.y);
    expect(latest?.width).toBe(expectedInitial.canvas.width);
    expect(latest?.height).toBe(expectedInitial.canvas.height);

    room.leave();
  });
});
