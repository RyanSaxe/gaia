// Side-effect CSS imports (`import "./style.css"`). Vite bundles them.
declare module "*.css";

// `import X from "./file.ts?worker"` returns a constructor for a worker that
// runs that file. Vite provides it.
declare module "*?worker" {
  const WorkerConstructor: new () => Worker;
  export default WorkerConstructor;
}

// `import text from "./file.svg?raw"` returns the file's text.
declare module "*?raw" {
  const text: string;
  export default text;
}

// `import url from "./picture.webp"` returns the image's URL. Vite serves it as a file.
declare module "*.webp" {
  const url: string;
  export default url;
}

// `import url from "./face.woff2"` returns the font's URL. Vite serves it as a file.
declare module "*.woff2" {
  const url: string;
  export default url;
}

// `import url from "./wind.ogg"` returns the recording's URL. Vite serves it as a file.
declare module "*.ogg" {
  const url: string;
  export default url;
}

// The same for the recordings of the painted world, `import url from "./steps.m4a"`.
declare module "*.m4a" {
  const url: string;
  export default url;
}

// `import { facts, judged } from "virtual:proving-ground"` returns the proving ground's facts and its fixed judgments.
// tools/proving-ground.ts builds them from the plan in tools/proving.ts at build time, as a Vite plugin.
declare module "virtual:proving-ground" {
  import type { CodeFacts } from "@gaia/schema";
  import type { Judgments } from "@gaia/world";
  export const facts: CodeFacts;
  export const judged: Judgments;
}
