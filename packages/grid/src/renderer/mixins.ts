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

export type CellRole = "gridcell" | "columnheader" | "rowheader" | "none" | "hidden";

/**
 * The options a {@link PlaceCellFn} call takes. They decide which element the cell gets, where it sits in the grid,
 * and how it is styled.
 */
export interface PlaceCellOpts {
  /** Identifies the cell across renders. The grid uses the key as given, so give each cell its own key, e.g. a fixture prefix plus the row index in the viewmodel's data (`ln-${viewModel.y0 + j}`). The same key gets the same element on the next render. Keys share one pool with the grid's own cells, so the prefix must not clash with them. */
  key: string;
  role: CellRole;
  /** CSS classes to add to the cell. */
  cls: CellClassList;
  /** The 1-based CSS grid column line the cell starts at. */
  gridCol: number;
  /* the cell's column among all columns of the grid, including those not rendered */
  colIndex?: number;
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
 * Adds a DOM listener on the cell for any event type. The grid removes the listener when the cell content is drawn
 * again or the cell is reused, so call it each time the content is drawn. Key, focus and clipboard listeners run only
 * for events on the cell itself, not on an element inside it. Call `preventDefault()` in a keydown listener to stop
 * the grid's own handling of the key, such as moving focus.
 */
// eslint-disable-next-line no-undef
export type CellListenerFn = <K extends keyof HTMLElementEventMap>(type: K, handler: (e: HTMLElementEventMap[K]) => void) => void;

/**
 * Places one cell in the grid for the current render. The grid provides the implementation; consumer code calls it
 * and should not write its own, except in rare cases. It sets the cell's column and spans, but not its row: the grid
 * puts the cell in its row (the first row, for a cell that spans rows).
 *
 * Returns `[cell, contentDirty, on]`:
 * - `cell`: the element for `opts.key`. The same key gets the same element across renders while it stays in view.
 * - `contentDirty`: `true` when the cell content must be drawn again.
 * - `on`: adds a DOM listener on the cell. See {@link CellListenerFn}. It has an effect only when
 *   `contentDirty` is `true`, so call it where the content is drawn.
 *
 * A cell whose key is not placed in a render is removed.
 */
export type PlaceCellFn = (opts: PlaceCellOpts) => [HTMLElement, boolean, CellListenerFn];

export const NOOP_LISTENER: CellListenerFn = () => {};

const FOCUSED_ELEMENT_EVENTS = new Set<string>(["keydown", "keyup", "focus", "blur", "focusin", "focusout", "copy", "cut", "paste"]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Constructor<T = object> = abstract new (...args: any[]) => T;

interface HasCellManager {
  cellManager: CellManager<PlaceCellOpts>;
}

export function WithCellPlacement<TBase extends Constructor<HasCellManager>>(Base: TBase) {
  abstract class Mixed extends Base {
    // Custom renderers and fixtures that need DOM events on a cell, such as key down, cannot add listeners to the cell's
    // element themselves. The grid reuses cell elements, for the same cell on the next draw and for another cell after
    // scrolling, and it cannot remove a listener it does not know about, so such a listener would run twice or for the
    // wrong cell. They add listeners through the grid instead:
    // 1. `listen` gives them a wrapper. When a custom renderer or fixture calls it, the wrapper adds the handler as a DOM
    //    listener on the cell's element, with the abort signal of a controller kept here for that cell. Key, focus and
    //    clipboard events fire on the focused element, so for those the handler runs only when the cell itself is the
    //    target, not an element inside it.
    // 2. The DOM calls the handler before the grid's own listeners on the grid container, so a key down handler that
    //    calls `preventDefault()` stops the grid's handling of that key.
    // 3. `removeListeners` sends the abort signal when the cell's content is drawn again or the cell goes back to the
    //    pool. That removes all of its handlers at once, so the element is reused without them.
    #listeners = new Map<HTMLElement, AbortController>();

    placeCellInDom(opts: PlaceCellOpts): [HTMLElement, boolean] {
      const [cell, isNewlyAcquired] = this.cellManager.acquire(opts.key, opts);
      const contentDirty = isNewlyAcquired || !opts.hintContentDirty;
      if (contentDirty) this.removeListeners(cell);
      return [cell, contentDirty];
    }

    listen(cell: HTMLElement): CellListenerFn {
      return (type, handler) => {
        let controller = this.#listeners.get(cell);
        if (!controller) {
          controller = new AbortController();
          this.#listeners.set(cell, controller);
        }
        const listener = FOCUSED_ELEMENT_EVENTS.has(type)
          ? (e: Parameters<typeof handler>[0]) => { if (e.target === cell) handler(e); }
          : handler;
        cell.addEventListener(type, listener, { signal: controller.signal });
      };
    }

    removeListeners(cell: HTMLElement): void {
      const controller = this.#listeners.get(cell);
      if (!controller) return;
      controller.abort();
      this.#listeners.delete(cell);
    }
  }
  return Mixed;
}

export class CellLayoutManager extends WithCellPlacement(class {
  cellManager: CellManager<PlaceCellOpts>;

  constructor(cellManager: CellManager<PlaceCellOpts>) {
    this.cellManager = cellManager;
  }
}) {}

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
