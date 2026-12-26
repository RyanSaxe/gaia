// Which keys somebody holds down.

type KeyEvent = Pick<
  KeyboardEvent,
  "key" | "code" | "metaKey" | "ctrlKey" | "altKey"
>;
export type HeldKey = Pick<KeyboardEvent, "key" | "code">;

const nameOf = ({ key }: Pick<KeyEvent, "key">): string => key.toLowerCase();
/** Its place on the keyboard: with Alt or Shift the same key gives another letter when it is let go. */
const placeOf = (event: HeldKey): string => event.code || nameOf(event);
/** Alt makes other letters of letters, but an arrow stays an arrow. */
const STAYS = /^(alt|arrow|page)/;

/**
 * The page isn't told of every release: a Mac says nothing of a key that is let go while Cmd is down, and whatever is
 * let go in another program is never heard here. Such a key would walk on by itself, so nothing is held any more once
 * Cmd is let go or the window is left.
 */
export class HeldKeys {
  readonly #down = new Map<string, string>();
  readonly #fresh = new Set<string>();

  /** Says false for a key that is part of a command such as Cmd+A. */
  press(event: KeyEvent): boolean {
    const name = nameOf(event);
    const isLetter = event.altKey && !STAYS.test(name);
    if (event.metaKey || event.ctrlKey || isLetter) return false;
    const place = placeOf(event);
    if (!this.#down.has(place)) this.#fresh.add(name);
    this.#down.set(place, name);
    return true;
  }
  release(event: HeldKey): void {
    if (nameOf(event) === "meta") this.forget();
    else this.#down.delete(placeOf(event));
  }
  forget(): void {
    this.#down.clear();
    this.#fresh.clear();
  }
  /** Whether one of these has gone down since this was asked last. A tap may be over before the next frame. */
  struck(...names: readonly string[]): boolean {
    return names.filter((name) => this.#fresh.delete(name)).length > 0;
  }
  has(...names: readonly string[]): boolean {
    return [...this.#down.values()].some((name) => names.includes(name));
  }
  /** The keys as somebody who listens anew would be told of them. */
  get all(): HeldKey[] {
    return [...this.#down].map(([code, key]) => ({ code, key }));
  }
}
