// The keys of the world: the page listens by this table, and the menu tells of it.

/** Names of keys as the browser gives them, in small letters. */
export const KEYS = {
  ahead: ["w", "arrowup"],
  back: ["s", "arrowdown"],
  left: ["a"],
  right: ["d"],
  run: ["shift"],
  turnLeft: ["q", "arrowleft"],
  turnRight: ["e", "arrowright"],
  lookUp: ["r", "pageup"],
  lookDown: ["f", "pagedown"],
  open: [" ", "enter"],
  map: ["m", "tab"],
  search: ["/"],
  sound: ["n"],
  leave: ["escape"],
} as const satisfies Record<string, readonly string[]>;

const NAMES: Readonly<Record<string, string>> = {
  " ": "Space",
  arrowup: "Up",
  arrowdown: "Down",
  arrowleft: "Left",
  arrowright: "Right",
  pageup: "Page Up",
  pagedown: "Page Down",
  escape: "Escape",
  enter: "Enter",
  shift: "Shift",
  tab: "Tab",
};
const named = (key: string): string => NAMES[key] ?? key.toUpperCase();
const either = (keys: readonly string[]): string =>
  keys.map(named).join(" or ");

/** What each key does, one line for each. */
export function keysToldOf(): string {
  const { ahead, left, back, right, turnLeft, turnRight } = KEYS;
  const letters = [ahead, left, back, right].map(([key]) => named(key));
  const arrows = [ahead[1], back[1]].map(named).join(" and ");
  const turns = turnLeft.map(
    (key, i) => `${named(key)} and ${named(turnRight[i] as string)}`,
  );
  return [
    `Walk: ${letters.join(", ")}, or ${arrows}`,
    `Run: hold ${either(KEYS.run)}`,
    `Turn: ${turns.join(", or ")}, or drag`,
    `Look up: ${either(KEYS.lookUp)}. Look down: ${either(KEYS.lookDown)}`,
    "Go somewhere: click it",
    `Read the code of a thing: double-click it, or press ${either(KEYS.open)} in front of it`,
    `Map: ${either(KEYS.map)}`,
    `Search: ${either(KEYS.search)}`,
    `Sound on or off: ${either(KEYS.sound)}`,
    `Back: ${either(KEYS.leave)}`,
  ].join("\n");
}
