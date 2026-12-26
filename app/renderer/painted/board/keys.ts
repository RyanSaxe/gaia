/** Whether a key goes to the page's program and writes nothing. */
export const isCommand = ({ metaKey, ctrlKey }: KeyboardEvent): boolean =>
  metaKey || ctrlKey;

/** Whether somebody wants to look for something, as with the browser's own bar, which would find nothing here. */
export const isFind = (event: KeyboardEvent): boolean =>
  isCommand(event) && event.key.toLowerCase() === "f";

/** The letter that a key writes, or nothing if it is held together with others. */
export const letterOf = (event: KeyboardEvent): string =>
  isCommand(event) || event.altKey ? "" : event.key;
