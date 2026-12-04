import CellManager from "./cell-manager";

export function addOrReplaceChildren(parent: HTMLElement, child: string | HTMLElement | HTMLElement[]): void {
  if (typeof child === "string") {
    parent.innerHTML = child;
  } else if (Array.isArray(child)) {
    parent.replaceChildren(...child);
  } else {
    parent.replaceChildren(child);
  }
}

/**
 * CSS classes to add to a cell. Falsy entries are skipped, so a class can be added with a condition, e.g.
 * `["header", isLast && "r-edge"]`.
 */
export type CellClassList = (string | false | null | undefined)[];

/**
 * The options a {@link PlaceCellFn} call takes. They decide which element the cell gets, where it sits in the grid,
 * and how it is styled.
 */
export interface PlaceCellOpts {
  /** Identifies the cell across renders. The grid uses the key as given, so give each cell its own key, e.g. a fixture prefix plus the row index in the viewmodel's data (`ln-${viewModel.y0 + j}`). The same key gets the same element on the next render. Keys share one pool with the grid's own cells, so the prefix must not clash with them. */
  key: string;
  /** CSS classes to add to the cell. */
  cls: CellClassList;
  /** The 1-based CSS grid row line the cell starts at. */
  gridRow: number;
  /** The 1-based CSS grid column line the cell starts at. */
  gridCol: number;
  /** Set to `true` when the content has not changed since the last render. The returned `contentDirty` is then `true` only for a cell that is new in the DOM. */
  hintContentDirty?: boolean;
  /** Styles to set on the cell: spans (`colspan`, `rowspan`), sticky offsets (`top`, `bottom`, `left`, `right`), a CSS `transform`, and sizes (`width`, `minWidth`, `maxWidth`). Offsets and sizes are in pixels. */
  extraStyles: {
    colspan?: number;
    rowspan?: number;
    top?: number;
    bottom?: number;
    left?: number;
    right?: number;
    transform?: string;
    width?: number;
    minWidth?: number;
    maxWidth?: number;
  };
}

/**
 * Places one cell in the grid for the current render. The grid provides the implementation; consumer code calls it
 * and should not write its own, except in rare cases.
 *
 * Returns `[cell, needAppend, contentDirty]`:
 * - `cell`: the element for `opts.key`. The same key gets the same element across renders while it stays in view.
 * - `needAppend`: `true` when the element is new to the DOM.
 * - `contentDirty`: `true` when the cell content must be drawn again.
 *
 * A cell whose key is not placed in a render is removed.
 */
export type PlaceCellFn = (opts: PlaceCellOpts) => [HTMLElement, boolean, boolean];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Constructor<T = object> = abstract new (...args: any[]) => T;

interface HasCellManager {
  cellManager: CellManager;
}

export function WithCellPlacement<TBase extends Constructor<HasCellManager>>(Base: TBase) {
  abstract class Mixed extends Base {
    placeCellInDom(opts: PlaceCellOpts): [HTMLElement, boolean, boolean] {
      const [cell, needAppend] = this.cellManager.acquire(opts.key);
      const contentDirty = needAppend || !opts.hintContentDirty;

      const cellCls = ["cell", ...opts.cls].filter(Boolean).join(" ");
      if (cell.className !== cellCls) {
        cell.className = cellCls;
      }

      const gridCol = opts.extraStyles.colspan
        ? `${opts.gridCol} / span ${opts.extraStyles.colspan}`
        : `${opts.gridCol}`;
      if (cell.style.gridColumn !== gridCol) {
        cell.style.gridColumn = gridCol;
      }
      const gridRow = opts.extraStyles.rowspan
        ? `${opts.gridRow} / span ${opts.extraStyles.rowspan}`
        : `${opts.gridRow}`;
      if (cell.style.gridRow !== gridRow) {
        cell.style.gridRow = gridRow;
      }

      if (opts.extraStyles.top !== undefined) {
        cell.style.top = `${opts.extraStyles.top}px`;
      }
      if (opts.extraStyles.left !== undefined) {
        cell.style.left = `${opts.extraStyles.left}px`;
      }
      if (opts.extraStyles.bottom !== undefined) {
        cell.style.bottom = `${opts.extraStyles.bottom}px`;
      }
      if (opts.extraStyles.right !== undefined) {
        cell.style.right = `${opts.extraStyles.right}px`;
      }
      if (opts.extraStyles.transform !== undefined && cell.style.transform !== opts.extraStyles.transform) {
        cell.style.transform = opts.extraStyles.transform;
      }
      if (opts.extraStyles.width !== undefined) {
        cell.style.width = `${opts.extraStyles.width}px`;
      }
      if (opts.extraStyles.minWidth !== undefined) {
        cell.style.minWidth = `${opts.extraStyles.minWidth}px`;
      }
      if (opts.extraStyles.maxWidth !== undefined) {
        cell.style.maxWidth = `${opts.extraStyles.maxWidth}px`;
      }

      return [cell, needAppend, contentDirty];
    }
  }
  return Mixed;
}

type EventHandler<T> = (payload: T) => void;

/**
 * Typed events. `TEvents` maps each event name to its payload type, e.g. {@link GridEvents} for the grid.
 */
export interface EventEmitter<TEvents extends Record<string, unknown>> {
  /**
   * Adds a listener for `event`. Handlers run asynchronously, after the code that raised the event has finished.
   * Returns a function that removes this listener.
   */
  on<K extends keyof TEvents>(event: K, handler: EventHandler<TEvents[K]>): () => void;
  /** Removes `handler` from `event`. Without `handler`, removes every listener of `event`. */
  off<K extends keyof TEvents>(event: K, handler?: EventHandler<TEvents[K]>): void;
  /** @internal */
  emit<K extends keyof TEvents>(event: K, payload: TEvents[K]): void;
  /** @internal */
  hasListeners<K extends keyof TEvents>(event: K): boolean;
  /** @internal */
  forwardFrom<TSource extends Record<string, unknown>>(
    source: EventEmitter<TSource>,
    events: (keyof TSource & keyof TEvents)[]
  ): () => void;
}

export function WithEvents<TEvents extends Record<string, unknown>>() {
  return function <TBase extends Constructor>(Base: TBase) {
    abstract class Mixed extends Base implements EventEmitter<TEvents> {
      #listeners = new Map<keyof TEvents, Set<EventHandler<unknown>>>();

      on<K extends keyof TEvents>(event: K, handler: EventHandler<TEvents[K]>): () => void {
        if (!this.#listeners.has(event)) {
          this.#listeners.set(event, new Set());
        }
        this.#listeners.get(event)!.add(handler as EventHandler<unknown>);
        this.listenersChanged(event);
        return () => this.off(event, handler);
      }

      off<K extends keyof TEvents>(event: K, handler?: EventHandler<TEvents[K]>): void {
        if (!handler) {
          this.#listeners.delete(event);
        } else {
          this.#listeners.get(event)?.delete(handler as EventHandler<unknown>);
        }
        this.listenersChanged(event);
      }

      // Called after every subscribe / unsubscribe. Subclasses that gate work on whether an event is
      // observed override this. Not generic and not protected on purpose: a generic override trips the
      // mixin typing and declaration emit rejects protected members on an anonymous mixin class.
      listenersChanged(_event: keyof TEvents): void {}

      emit<K extends keyof TEvents>(event: K, payload: TEvents[K]): void {
        setTimeout(() => {
          this.#listeners.get(event)?.forEach((handler) => handler(payload));
        }, 0);
      }

      hasListeners<K extends keyof TEvents>(event: K): boolean {
        return (this.#listeners.get(event)?.size ?? 0) > 0;
      }

      forwardFrom<TSource extends Record<string, unknown>>(
        source: EventEmitter<TSource>,
        events: (keyof TSource & keyof TEvents)[]
      ): () => void {
        const unsubscribers: (() => void)[] = [];

        for (const event of events) {
          const unsub = source.on(event, (payload) => {
            this.emit(event as keyof TEvents, payload as unknown as TEvents[keyof TEvents]);
          });
          unsubscribers.push(unsub);
        }

        return () => unsubscribers.forEach((unsub) => unsub());
      }
    }
    return Mixed;
  };
}
