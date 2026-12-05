export interface CellDecorator<TOpts> {
  apply: (el: HTMLElement, opts: TOpts) => void;
  clear: (el: HTMLElement) => void;
}

export default class CellManager<TOpts> {
  #pool: HTMLElement[] = [];
  #activeCells: Map<string, HTMLElement> = new Map();
  #usedKeys: Set<string> = new Set();
  #decorators: CellDecorator<TOpts>[];
  onRelease: (key: string, cell: HTMLElement) => void = () => {};

  constructor(decorators: CellDecorator<TOpts>[]) {
    this.#decorators = decorators;
  }

  beginFrame(): void {
    this.#usedKeys.clear();
  }

  acquire(key: string, opts: TOpts): [HTMLElement, isNewlyAcquired: boolean] {
    this.#usedKeys.add(key);
    let cell = this.#activeCells.get(key);
    const isNewlyAcquired = !cell;
    if (!cell) {
      cell = this.#pool.length > 0 ? this.#pool.pop()! : document.createElement("div");
      this.#activeCells.set(key, cell);
    }

    for (const decorator of this.#decorators) decorator.apply(cell, opts);

    return [cell, isNewlyAcquired];
  }

  endFrame(): HTMLElement[] {
    const toRemove: HTMLElement[] = [];

    for (const [key, cell] of this.#activeCells) {
      if (!this.#usedKeys.has(key)) {
        toRemove.push(cell);
        this.onRelease(key, cell);
        this.#release(cell);
        this.#activeCells.delete(key);
      }
    }

    return toRemove;
  }

  #release(cell: HTMLElement): void {
    for (let i = this.#decorators.length - 1; i >= 0; i--) this.#decorators[i].clear(cell);
    this.#pool.push(cell);
  }

  get poolSize(): number {
    return this.#pool.length;
  }

  get activeCount(): number {
    return this.#activeCells.size;
  }
}
