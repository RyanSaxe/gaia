// Pictures in a text that is written in Markdown. A drawing that lies in the
// project is shown where its lines stand. The lines of any other picture are left
// out: nobody reads a tag.

const URL_OF = /(?:srcset|src)\s*=\s*["']([^"'\s]+)/i;
const IN_MARKDOWN = /!\[[^\]]*\]\(\s*<?([^)\s>]+)/;
/** A line that holds nothing but pictures, written in Markdown or as tags. */
const ONLY_MARKDOWN =
  /^\s*(?:\[?\s*!\[[^\]]*\]\([^)]*\)\s*(?:\]\([^)]*\))?\s*)+$/;
const ONLY_TAGS =
  /^\s*(?:<(?:a|p|div|center)\b[^>]*>\s*)*<img\b[^>]*>\s*(?:<\/(?:a|p|div|center)>\s*)*$/i;
/** Lines that one picture may take. */
const LONGEST = 40;

/** Lines, from 0, that a picture stands in. Without a drawing they are left out. */
export interface Picture {
  readonly from: number;
  readonly to: number;
  readonly drawing?: Drawing;
}
export interface Drawing {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
}

/** Where a link in the file at `path` leads within the project, or undefined if it leads out of it. */
export function targetOf(url: string, path: string): string | undefined {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(url)) return undefined;
  const steps = url.startsWith("/") ? [] : path.split("/").slice(0, -1);
  let plain: string;
  try {
    plain = decodeURIComponent(url.replace(/[?#].*$/, ""));
  } catch {
    return undefined; // A link that nobody could follow.
  }
  for (const step of plain.split("/")) {
    if (step === "..") {
      if (steps.pop() === undefined) return undefined;
    } else if (step !== "" && step !== ".") steps.push(step);
  }
  return steps.join("/");
}

/** A text as a drawing, with the size it gives itself, or undefined if it is none. */
function drawingOf(svg: string): Drawing | undefined {
  if (!/<svg[\s>]/i.test(svg.slice(0, 2000))) return undefined;
  const head = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? "";
  const box =
    /\sviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(
      head,
    );
  const sizeOf = (name: string, inBox: string | undefined): number => {
    const own = new RegExp(
      `\\s${name}\\s*=\\s*["']([\\d.]+)(?:px)?["']`,
      "i",
    ).exec(head);
    return Number(own?.[1]) || Number(inBox ?? 0);
  };
  const width = sizeOf("width", box?.[1]);
  const height = sizeOf("height", box?.[2]);
  return width > 0 && height > 0 ? { svg, width, height } : undefined;
}

/** The last line of a picture that begins on this one, or undefined if none does. */
function endOfPicture(
  lines: readonly string[],
  from: number,
): number | undefined {
  const first = lines[from] as string;
  const lineWith = (sign: RegExp): number => {
    let to = from;
    while (to < lines.length && to - from < LONGEST) {
      if (sign.test(lines[to] as string)) break;
      to++;
    }
    return to;
  };
  if (/^\s*<picture\b/i.test(first)) {
    const to = lineWith(/<\/picture>/i);
    return /<\/picture>\s*$/i.test(lines[to] ?? "") ? to : undefined;
  }
  if (/^\s*<img\b[^>]*$/i.test(first)) {
    const to = lineWith(/>/);
    return /^[^<]*>\s*$/.test(lines[to] ?? "") ? to : undefined;
  }
  return ONLY_MARKDOWN.test(first) || ONLY_TAGS.test(first) ? from : undefined;
}

/** The address of a picture. The board is dark, so a drawing made for the dark is the right one. */
function urlIn(text: string): string | undefined {
  const tags = text.match(/<(?:source|img)\b[^>]*>/gi) ?? [];
  const tag =
    tags.find((t) => /prefers-color-scheme\s*:\s*dark/i.test(t)) ??
    tags.find((t) => /^<img/i.test(t));
  return (tag === undefined ? IN_MARKDOWN : URL_OF).exec(tag ?? text)?.[1];
}

/** `textOf` gives a file's text, if there is one. */
export function picturesIn(
  lines: readonly string[],
  path: string,
  textOf: (path: string) => string | null | undefined,
): Picture[] {
  const pictures: Picture[] = [];
  let isCode = false;
  for (let from = 0; from < lines.length; from++) {
    const line = lines[from] as string;
    if (/^\s*(```|~~~)/.test(line)) {
      isCode = !isCode;
      continue;
    }
    const mayBegin = !isCode && /<picture|<img|!\[/i.test(line);
    const to = mayBegin ? endOfPicture(lines, from) : undefined;
    if (to === undefined) continue;
    const url = urlIn(lines.slice(from, to + 1).join("\n"));
    const target = url === undefined ? undefined : targetOf(url, path);
    const text = target === undefined ? undefined : textOf(target);
    const drawing = text ? drawingOf(text) : undefined;
    pictures.push(drawing === undefined ? { from, to } : { from, to, drawing });
    from = to;
  }
  return pictures;
}
