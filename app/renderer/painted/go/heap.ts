/** Numbers in the order of their ranks, the lowest first. */
export class Heap {
  readonly #items: number[] = [];
  readonly #ranks: number[] = [];

  get size(): number {
    return this.#items.length;
  }

  push(item: number, rank: number): void {
    const [items, ranks] = [this.#items, this.#ranks];
    let i = items.length;
    items.push(item);
    ranks.push(rank);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if ((ranks[up] as number) <= rank) break;
      items[i] = items[up] as number;
      ranks[i] = ranks[up] as number;
      i = up;
    }
    items[i] = item;
    ranks[i] = rank;
  }

  pop(): number | undefined {
    const [items, ranks] = [this.#items, this.#ranks];
    const [top] = items;
    const item = items.pop();
    const rank = ranks.pop();
    const count = items.length;
    if (item === undefined || rank === undefined || count === 0) return top;
    let i = 0;
    for (;;) {
      let down = 2 * i + 1;
      if (down >= count) break;
      const [left, right] = [ranks[down] as number, ranks[down + 1]];
      if (right !== undefined && right < left) down++;
      if ((ranks[down] as number) >= rank) break;
      items[i] = items[down] as number;
      ranks[i] = ranks[down] as number;
      i = down;
    }
    items[i] = item;
    ranks[i] = rank;
    return top;
  }
}
