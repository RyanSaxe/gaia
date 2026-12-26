// The lists of what is seen with their stands on the chip, for whoever draws by them.

import type { Camera, Planes } from "../view/camera.ts";
import type { Seen } from "../view/seen.ts";
import { PER_STAND } from "../view/stand.ts";
import { Lookout, type Sight } from "./lookout.ts";
import type { Scene } from "./scene.ts";
import { Sunward } from "./sunward.ts";

type Gl = WebGL2RenderingContext;

/** A buffer that holds the stands of one list. */
class OnChip {
  readonly #gl: Gl;
  readonly buffer: WebGLBuffer;
  #room = 0;

  constructor(gl: Gl) {
    this.#gl = gl;
    this.buffer = gl.createBuffer();
  }

  put({ stands, count }: Sight): void {
    const gl = this.#gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    if (stands.length > this.#room) {
      this.#room = stands.length;
      gl.bufferData(gl.ARRAY_BUFFER, stands.byteLength, gl.DYNAMIC_DRAW);
    }
    if (count > 0) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, stands, 0, count * PER_STAND);
    }
  }

  drop(): void {
    this.#gl.deleteBuffer(this.buffer);
  }
}

/** One eye. Every eye has lists of its own, so a picture from elsewhere doesn't disturb that of the walk. What it sees is good until it looks again. */
export class Viewer {
  #lookout: Lookout;
  readonly #chip: OnChip;

  constructor(gl: Gl, scene: Scene) {
    this.#lookout = new Lookout(scene);
    this.#chip = new OnChip(gl);
  }

  /** Looks at another scene from now on. */
  turnTo(scene: Scene): void {
    this.#lookout = new Lookout(scene);
  }

  see(camera: Camera): Seen {
    const sight = this.#lookout.see(camera);
    this.#chip.put(sight);
    return { ...sight, buffer: this.#chip.buffer };
  }

  drop(): void {
    this.#chip.drop();
  }
}

/** The same for the sun, which sees what may throw a shadow into a map. */
export class SunViewer {
  #sunward: Sunward;
  readonly #chip: OnChip;

  constructor(gl: Gl, scene: Scene) {
    this.#sunward = new Sunward(scene);
    this.#chip = new OnChip(gl);
  }

  /** Looks at another scene from now on. */
  turnTo(scene: Scene): void {
    this.#sunward = new Sunward(scene);
  }

  /** `planes` bound what the sun sees of the map. */
  readonly castersIn = (planes: Planes): Seen => {
    const sight = this.#sunward.see(planes);
    this.#chip.put(sight);
    return { ...sight, buffer: this.#chip.buffer };
  };

  drop(): void {
    this.#chip.drop();
  }
}
