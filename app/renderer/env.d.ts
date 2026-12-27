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

// `import url from "./steps.m4a"` returns the recording's URL. Vite serves it as a file.
declare module "*.m4a" {
  const url: string;
  export default url;
}
