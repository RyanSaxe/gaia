const waiting: (() => void)[] = [];
/** One for all rests. The browser never lets go of a channel that was opened, and whoever waits for a file rests thousands of times. */
let channel: MessageChannel | undefined;

function opened(): MessageChannel {
  const made = new MessageChannel();
  made.port1.addEventListener("message", () => waiting.shift()?.());
  made.port1.start();
  return made;
}

/** Lets the page do what waits, such as painting. A timer would rest for a second or longer in a window that nobody sees. */
export function rest(): Promise<void> {
  channel ??= opened();
  const { port2 } = channel;
  return new Promise((resolve) => {
    waiting.push(resolve);
    port2.postMessage(undefined);
  });
}
