/** Things to be weighed, the cheapest first. */
export class Heap<T> {
  readonly #costs: number[] = [];
  readonly #things: T[] = [];

  push(cost: number, thing: T): void {
    const costs = this.#costs;
    const things = this.#things;
    let i = costs.length;
    costs.push(cost);
    things.push(thing);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if ((costs[up] as number) <= cost) break;
      costs[i] = costs[up] as number;
      things[i] = things[up] as T;
      i = up;
    }
    costs[i] = cost;
    things[i] = thing;
  }

  pop(): { readonly cost: number; readonly thing: T } | undefined {
    const costs = this.#costs;
    const things = this.#things;
    const [cost, thing] = [costs[0], things[0]];
    const [last, moved] = [costs.pop(), things.pop()];
    if (cost === undefined || last === undefined) return undefined;
    const count = costs.length;
    if (count > 0) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= count) break;
        const isLess = (costs[k + 1] ?? Infinity) < (costs[k] as number);
        if (isLess) k++;
        if ((costs[k] as number) >= last) break;
        costs[i] = costs[k] as number;
        things[i] = things[k] as T;
        i = k;
      }
      costs[i] = last;
      things[i] = moved as T;
    }
    return { cost, thing: thing as T };
  }
}
