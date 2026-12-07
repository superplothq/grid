import { BaseViewModel } from "./layout-proto";
import { FacetData } from "./types";
import { readInt, resolveFacetSpan } from "./utils";

export type FixtureSide = "top" | "left" | "bottom" | "right";

/**
 * The cell a pointer event is on, one shape per kind of cell (`cellType`, also the cell's `data-cell-type`).
 * A row or column header that spans several rows or columns reports its whole span (`row..toRow`, `col..toCol`),
 * not only the part in view.
 */
export type CellTarget =
  | { cellType: "value"; row: number; col: number }
  | { cellType: "row-facet"; level: number; row: number; toRow: number }
  | { cellType: "column-facet"; level: number; col: number; toCol: number }
  | { cellType: "header"; level: number; trackIndex: number }
  | { cellType: "fixture"; side: FixtureSide; index: number; row?: number; col?: number };

export type CellEventPayload<E extends Event = MouseEvent> = CellTarget & { cell: HTMLElement; originalEvent: E };

/** Stable, readable identity of a target: `value:3:1`, `row-facet:0:5`, `column-facet:1:7`, `header:0:2`, `fixture:left:0:12`. */
export function cellTargetKey(target: CellTarget): string {
  switch (target.cellType) {
  case "value": return `value:${target.row}:${target.col}`;
  case "row-facet": return `row-facet:${target.level}:${target.row}`;
  case "column-facet": return `column-facet:${target.level}:${target.col}`;
  case "header": return `header:${target.level}:${target.trackIndex}`;
  case "fixture": return `fixture:${target.side}:${target.index}:${target.row ?? target.col}`;
  }
}

/**
 * One hovered area: the cells inside both its row range and its column range. Both ends are included, and an
 * omitted range means the whole axis. So `{ rows: [3, 3] }` is row 3, `{ cols: [2, 2] }` is column 2, and both
 * together are one cell. A cross is two areas. `source` is the cell the pointer is on, when the hover came from
 * the pointer.
 */
export interface HoverRect {
  rows?: [from: number, to: number];
  cols?: [from: number, to: number];
  source?: CellTarget;
}

/**
 * What the grid passes to a {@link HoverStyleRenderer} besides the hovered areas.
 */
export interface HoverStyleContext {
  /** The rendered range. Only cells in it exist, so CSS for cells outside it has no effect. */
  viewport: BaseViewModel;
  /** The grid's id, also set as `data-grid-id` on the grid container. */
  gridId: string;
  /** Number of row facet levels, for targeting row header cells by `data-level`. */
  numRowFacetLevels: number;
  /** Number of column facet levels, for targeting column header cells by `data-level`. */
  numColFacetLevels: number;
}

/**
 * Returns the CSS for the hovered cells. A hover does not touch each cell. Every cell carries data attributes
 * (`data-cell-type`, `data-row`, `data-col`, `data-level`), so one stylesheet with selectors on those attributes
 * styles all hovered cells at once. This renderer builds that stylesheet's CSS; the grid applies it.
 *
 * The grid passes the hovered area as `rects`, a list of row and column ranges, and `ctx`. For a hover on row 3,
 * column 2:
 *
 * | Hover effect | `rects`                                | Target                                    |
 * |---|---|---|
 * | row          | `[{ rows: [3, 3] }]`                   | `[data-row="3"]`                          |
 * | column       | `[{ cols: [2, 2] }]`                   | `[data-col="2"]`                          |
 * | cell         | `[{ rows: [3, 3], cols: [2, 2] }]`     | `[data-row="3"][data-col="2"]`            |
 * | cross        | `[{ rows: [3, 3] }, { cols: [2, 2] }]` | `[data-row="3"]` and `[data-col="2"]`      |
 *
 * ```ts
 * const outlineHover: HoverStyleRenderer = (rects) => rects.map((r) =>
 *   `.cell[data-cell-type="value"]${r.rows ? `[data-row="${r.rows[0]}"]` : ""}${r.cols ? `[data-col="${r.cols[0]}"]` : ""}` +
 *   ` { outline: 2px solid orange; }`).join("\n");
 * ```
 */
export type HoverStyleRenderer = (rects: HoverRect[], ctx: HoverStyleContext) => string;

export type HoverEffect = "none" | "cell" | "row" | "column" | "cross";

interface FacetSource {
  rowFacets: FacetData;
  columnFacets: FacetData;
}

type CellLike = { dataset: Record<string, string | undefined> };

/** Reads a cell's identity from its data attributes, resolving facet spans against the viewmodel. */
export function resolveCellTarget(cell: CellLike, data: FacetSource): CellTarget {
  const d = cell.dataset;
  switch (d.cellType) {
  case "value":
    return { cellType: "value", row: Number(d.row), col: Number(d.col) };
  case "row-facet": {
    const level = Number(d.level);
    const [row, toRow] = resolveFacetSpan(data.rowFacets, level, Number(d.row));
    return { cellType: "row-facet", level, row, toRow };
  }
  case "column-facet": {
    const level = Number(d.level);
    const [col, toCol] = resolveFacetSpan(data.columnFacets, level, Number(d.col));
    return { cellType: "column-facet", level, col, toCol };
  }
  case "header":
    return { cellType: "header", level: Number(d.level), trackIndex: Number(d.trackIndex) };
  case "fixture":
    return {
      cellType: "fixture",
      side: d.fixtureSide as FixtureSide,
      index: Number(d.fixtureIndex),
      ...(d.row !== undefined && { row: Number(d.row) }),
      ...(d.col !== undefined && { col: Number(d.col) }),
    };
  default:
    throw new Error(`Unknown cell type ${d.cellType}`);
  }
}

/** Maps a hovered cell to the rectangles the built-in hover effect should cover. */
export function hoverRectsFor(target: CellTarget, effect: HoverEffect): HoverRect[] | null {
  switch (target.cellType) {
  case "value": {
    const rows: [number, number] = [target.row, target.row];
    const cols: [number, number] = [target.col, target.col];
    switch (effect) {
    case "cell": return [{ rows, cols, source: target }];
    case "row": return [{ rows, source: target }];
    case "column": return [{ cols, source: target }];
    case "cross": return [{ rows, source: target }, { cols, source: target }];
    case "none": return null;
    }
  }
  // eslint-disable-next-line no-fallthrough
  case "row-facet":
    return [{ rows: [target.row, target.toRow], source: target }];
  case "column-facet":
    return [{ cols: [target.col, target.toCol], source: target }];
  default:
    return null;
  }
}

const mix = (backgroundVar: string) =>
  `color-mix(in srgb, var(${backgroundVar}), var(--highlight-base-color) calc(var(--hover-color-mix-percentage) * 1%))`;

/**
 * The default hover style. It builds a CSS selector for each hovered cell and gives it a background from the
 * theme: the cell's own background mixed with the theme's highlight color.
 *
 * Example: with hover effect "row", the pointer moves onto a data cell in row 3. The grid calls
 * ```ts
 * defaultHoverStyleRenderer(
 *   [{ rows: [3, 3], source: { cellType: "value", row: 3, col: 2 } }],
 *   { gridId: "g1", viewport, numRowFacetLevels: 2, numColFacetLevels: 1 },
 * );
 * ```
 * and it returns
 * ```css
 * [data-grid-id="g1"] .cell[data-cell-type="value"][data-row="3"],
 * [data-grid-id="g1"] .cell[data-cell-type="fixture"][data-row="3"]
 *   { background: color-mix(in srgb, var(--value-background-color), var(--highlight-base-color) ...) }
 * [data-grid-id="g1"] .cell.row-facet.facet-r-edge[data-row="3"]
 *   { background: color-mix(in srgb, var(--row-facet-background-color), var(--highlight-base-color) ...) }
 * ```
 * - Data and fixture cells of the row get the value background tint.
 * - Only the deepest row header of the row gets a tint. A parent header such as "Europe" spans other rows too, so
 *   tinting it would mark rows that are not hovered.
 * - A range of rows gets one selector per row, because a CSS attribute selector cannot match a range of numbers.
 *   Only rows in `ctx.viewport` get a selector, since only those cells exist.
 * - A hover on a header cell tints its whole span, and that header plus every deeper header in it.
 */
export const defaultHoverStyleRenderer: HoverStyleRenderer = (rects, ctx) => {
  const scope = `[data-grid-id="${ctx.gridId}"] .cell`;
  const value: string[] = [];
  const rowFacet: string[] = [];
  const colFacet: string[] = [];
  const { viewport } = ctx;

  for (const rect of rects) {
    const source = rect.source;
    const rowFrom = Math.max(rect.rows?.[0] ?? viewport.y0, viewport.y0);
    const rowTo = Math.min(rect.rows?.[1] ?? viewport.y1 - 1, viewport.y1 - 1);
    const colFrom = Math.max(rect.cols?.[0] ?? viewport.x0, viewport.x0);
    const colTo = Math.min(rect.cols?.[1] ?? viewport.x1 - 1, viewport.x1 - 1);
    if (rowFrom > rowTo || colFrom > colTo) continue;

    if (rect.rows && rect.cols) {
      for (let r = rowFrom; r <= rowTo; r++) {
        for (let c = colFrom; c <= colTo; c++) {
          value.push(`${scope}[data-cell-type="value"][data-row="${r}"][data-col="${c}"]`);
        }
      }
    } else if (rect.rows) {
      const fromLevel = source?.cellType === "row-facet" ? source.level : null;
      for (let r = rowFrom; r <= rowTo; r++) {
        value.push(`${scope}[data-cell-type="value"][data-row="${r}"]`, `${scope}[data-cell-type="fixture"][data-row="${r}"]`);
        if (fromLevel === null) {
          rowFacet.push(`${scope}.row-facet.facet-r-edge[data-row="${r}"]`);
        } else {
          for (let l = fromLevel; l < ctx.numRowFacetLevels; l++) {
            rowFacet.push(`${scope}[data-cell-type="row-facet"][data-level="${l}"][data-row="${r}"]`);
          }
        }
      }
    } else if (rect.cols) {
      const fromLevel = source?.cellType === "column-facet" ? source.level : null;
      for (let c = colFrom; c <= colTo; c++) {
        value.push(`${scope}[data-cell-type="value"][data-col="${c}"]`, `${scope}[data-cell-type="fixture"][data-col="${c}"]`);
        if (fromLevel === null) {
          colFacet.push(`${scope}.col-facet.facet-b-edge[data-col="${c}"]`);
        } else {
          for (let l = fromLevel; l < ctx.numColFacetLevels; l++) {
            colFacet.push(`${scope}[data-cell-type="column-facet"][data-level="${l}"][data-col="${c}"]`);
          }
        }
      }
    }
  }

  const rules: string[] = [];
  if (value.length) rules.push(`${value.join(",")}{background:${mix("--value-background-color")}}`);
  if (rowFacet.length) rules.push(`${rowFacet.join(",")}{background:${mix("--row-facet-background-color")}}`);
  if (colFacet.length) rules.push(`${colFacet.join(",")}{background:${mix("--column-facet-background-color")}}`);
  return rules.join("\n");
};

export interface CellPointerTrackerOpts {
  resolve: (cell:HTMLElement) => CellTarget;
  cellFromTarget: (target: EventTarget | null) => HTMLElement | null;
  elementAt: (x: number, y: number) => Element | null;
  // Whether hover / click should be resolved right now. The owner decides from listener presence and
  // from grid activity (scrolling, rendering). While hover is inactive, moves only record the pointer
  // position; `refresh()` once it is active again re-resolves under that position, which also covers
  // cells that moved under a stationary cursor or were recycled by the cell pool.
  hoverActive: () => boolean;
  clickActive: () => boolean;
  onOver: (payload: CellEventPayload) => void;
  onOut: (payload: CellEventPayload) => void;
  onClick: (payload: CellEventPayload) => void;
}

/** Turns raw pointer events on the grid container into per-cell enter / leave / click. */
export class CellPointerTracker {
  #opts: CellPointerTrackerOpts;
  #current: { cell: HTMLElement; target: CellTarget; key: string } | null = null;
  #lastPointer: { x: number; y: number } | null = null;
  #lastEvent: MouseEvent | null = null;
  #suppressClick = false;

  constructor(opts: CellPointerTrackerOpts) {
    this.#opts = opts;
  }

  attach(container: HTMLElement): void {
    container.addEventListener("mousemove", (e) => this.handleMove(e));
    container.addEventListener("mouseleave", (e) => this.handleLeave(e));
    container.addEventListener("click", (e) => this.handleClick(e));
  }

  handleMove(e: MouseEvent): void {
    this.#lastPointer = { x: e.clientX, y: e.clientY };
    this.#lastEvent = e;
    this.#suppressClick = false;
    if (!this.#opts.hoverActive()) return;
    const cell = this.#opts.cellFromTarget(e.target);
    // Between renders a node keeps its key, so the same element is the same cell. Only refresh() after a
    // render has to resolve again, since that is when the pool may have reused the node for another key.
    if (cell !== null && cell === this.#current?.cell) return;
    this.#transitionTo(cell, e);
  }

  handleLeave(e: MouseEvent): void {
    this.#lastPointer = null;
    this.#transitionTo(null, e);
  }

  handleClick(e: MouseEvent): void {
    if (this.#suppressClick) {
      this.#suppressClick = false;
      return;
    }
    if (!this.#opts.clickActive()) return;
    const cell = this.#opts.cellFromTarget(e.target);
    if (!cell) return;
    this.#opts.onClick({ ...this.#opts.resolve(cell), cell, originalEvent: e });
  }

  // The drag's mouseup fires a click on whatever the pointer is over. Swallow it so a resize never reads
  // as a cell click; a mousemove after the click clears the flag in case no click follows.
  suppressNextClick(): void {
    this.#suppressClick = true;
  }

  /** Re-resolves the cell under the last known pointer position and emits leave / enter if it changed. */
  refresh(): void {
    if (!this.#opts.hoverActive() || !this.#lastPointer || !this.#lastEvent) return;
    const el = this.#opts.elementAt(this.#lastPointer.x, this.#lastPointer.y);
    this.#transitionTo(this.#opts.cellFromTarget(el), this.#lastEvent);
  }

  #transitionTo(cell: HTMLElement | null, e: MouseEvent): void {
    let next: { cell: HTMLElement; target: CellTarget; key: string } | null = null;
    if (cell) {
      const target = this.#opts.resolve(cell);
      next = { cell, target, key: cellTargetKey(target) };
    }
    if (next?.key === this.#current?.key && next?.cell === this.#current?.cell) return;

    const prev = this.#current;
    this.#current = next;
    if (prev) this.#opts.onOut({ ...prev.target, cell: prev.cell, originalEvent: e });
    if (next) this.#opts.onOver({ ...next.target, cell: next.cell, originalEvent: e });
  }
}

/** A cell's position in ARIA numbering: 1-based, counting every row and column of the grid, rendered or not. */
export interface GridPosition {
  rowIndex: number;
  colIndex: number;
}

export interface CellFocusTrackerOpts {
  size: () => { rows: number; cols: number };
  isRendered: (pos: GridPosition) => boolean;
  scrollIntoView: (pos: GridPosition) => void;
  pageSize: () => number;
  onFocus: (cell: HTMLElement, e: FocusEvent) => void;
}

function positionOf(cell: Element): GridPosition {
  return { rowIndex: readInt(cell.parentElement!, "aria-rowindex", 0), colIndex: readInt(cell, "aria-colindex", 0) };
}

/** Keyboard navigation and the grid's single tab stop. */
export class CellFocusTracker {
  static readonly #FOCUSABLE_CELL = ".cell[aria-colindex]";
  #opts: CellFocusTrackerOpts;
  #con!: HTMLElement;
  #saved: { pos: GridPosition; raiseEvent: boolean } | undefined;
  #hasTabStop = false;
  #raiseEvent = true;

  constructor(opts: CellFocusTrackerOpts) {
    this.#opts = opts;
  }

  attach(container: HTMLElement): void {
    this.#con = container;
    container.setAttribute("tabindex", "-1");
    container.addEventListener("focusin", (e) => this.handleFocusIn(e));
    container.addEventListener("keydown", (e) => this.handleKeyDown(e));
  }

  handleFocusIn(e: FocusEvent): void {
    const target = e.target as HTMLElement;
    if (target === this.#con) {
      if (!this.#saved) this.#tabStop()?.focus({ preventScroll: true });
      return;
    }
    const cell = target.closest<HTMLElement>(CellFocusTracker.#FOCUSABLE_CELL);
    if (!cell || !this.#con.contains(cell)) return;
    this.#setTabStop(cell);
    if (this.#raiseEvent) this.#opts.onFocus(cell, e);
  }

  handleKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement;
    let cell: HTMLElement | null = null;
    let from: GridPosition;
    let rowSpan = 1;
    let colSpan = 1;
    if (target === this.#con) {
      if (!this.#saved) return;
      from = this.#saved.pos;
    } else if (target.matches(CellFocusTracker.#FOCUSABLE_CELL)) {
      cell = target;
      if (e.defaultPrevented) return;
      from = positionOf(cell);
      rowSpan = readInt(cell, "aria-rowspan", 1);
      colSpan = readInt(cell, "aria-colspan", 1);
    } else {
      return;
    }
    if (e.altKey) return;

    const { rows, cols } = this.#opts.size();
    const { rowIndex: r, colIndex: c } = from;
    const toGridEdge = e.ctrlKey || e.metaKey;
    let to: GridPosition;
    let step: [number, number];
    switch (e.key) {
    case "ArrowUp": to = { rowIndex: r - 1, colIndex: c }; step = [-1, 0]; break;
    case "ArrowDown": to = { rowIndex: r + rowSpan, colIndex: c }; step = [1, 0]; break;
    case "ArrowLeft": to = { rowIndex: r, colIndex: c - 1 }; step = [0, -1]; break;
    case "ArrowRight": to = { rowIndex: r, colIndex: c + colSpan }; step = [0, 1]; break;
    case "Home": to = { rowIndex: toGridEdge ? 1 : r, colIndex: 1 }; step = [0, 1]; break;
    case "End": to = { rowIndex: toGridEdge ? rows : r, colIndex: cols }; step = [0, -1]; break;
    case "PageUp": to = { rowIndex: Math.max(1, r - this.#opts.pageSize()), colIndex: c }; step = [-1, 0]; break;
    case "PageDown": to = { rowIndex: Math.min(rows, r + this.#opts.pageSize()), colIndex: c }; step = [1, 0]; break;
    default: return;
    }
    e.preventDefault();
    this.#moveTo(to, step, cell);
  }

  /**
   * Called for every cell the grid releases to the pool, before its attributes are cleared and it is removed. Acts
   * only on the tab stop cell, whose position is kept while the grid container takes the tab stop, and on a cell that
   * holds focus, which moves focus to the grid container.
   */
  removeFocusFromCell(cell: HTMLElement): void {
    if (cell.getAttribute("tabindex") === "0") {
      this.#saved = { pos: positionOf(cell), raiseEvent: false };
      this.#con.setAttribute("tabindex", "0");
    }
    const active = this.#activeElement();
    if (active && cell.contains(active)) this.#con.focus({ preventScroll: true });
  }

  /**
   * When the focused cell goes back to the pool, or a key moves focus to a cell that is not drawn yet, focus moves to
   * the grid container and the cell's position is kept. Only a render brings a cell into the DOM, so after each render
   * this checks whether the kept position is drawn; if it is, the cell becomes the tab stop and gets focus back if the
   * grid had it. While no position is kept, it does nothing, except on the first render, where the first cell becomes
   * the tab stop.
   */
  afterRender(): void {
    if (!this.#saved) {
      if (!this.#hasTabStop) {
        const first = this.#topLeftCell();
        if (first) this.#setTabStop(first);
      }
      return;
    }
    const { rows, cols } = this.#opts.size();
    const pos = { rowIndex: Math.min(this.#saved.pos.rowIndex, rows), colIndex: Math.min(this.#saved.pos.colIndex, cols) };
    if (!this.#opts.isRendered(pos)) return;
    const cell = this.#findCell(pos);
    if (!cell) return;
    const active = this.#activeElement();
    const hasFocus = active !== null && this.#con.contains(active);
    const raiseEvent = this.#saved.raiseEvent;
    this.#setTabStop(cell);
    if (!hasFocus) return;
    this.#raiseEvent = raiseEvent;
    cell.focus({ preventScroll: true });
    this.#raiseEvent = true;
  }

  #moveTo(to: GridPosition, step: [number, number], from: HTMLElement | null): void {
    const { rows, cols } = this.#opts.size();
    let pos = to;
    while (pos.rowIndex >= 1 && pos.rowIndex <= rows && pos.colIndex >= 1 && pos.colIndex <= cols) {
      if (!this.#opts.isRendered(pos)) {
        from?.setAttribute("tabindex", "-1");
        this.#saved = { pos, raiseEvent: true };
        this.#con.setAttribute("tabindex", "0");
        this.#opts.scrollIntoView(pos);
        return;
      }
      const cell = this.#findCell(pos);
      if (cell) {
        cell.focus({ preventScroll: true });
        this.#opts.scrollIntoView(pos);
        return;
      }
      pos = { rowIndex: pos.rowIndex + step[0], colIndex: pos.colIndex + step[1] };
    }
  }

  #setTabStop(cell: HTMLElement): void {
    const prev = this.#tabStop();
    if (prev !== cell) {
      prev?.setAttribute("tabindex", "-1");
      cell.setAttribute("tabindex", "0");
    }
    this.#saved = undefined;
    this.#con.setAttribute("tabindex", "-1");
    this.#hasTabStop = true;
  }

  #tabStop(): HTMLElement | null {
    return this.#con.querySelector<HTMLElement>(":scope > .grid-row > .cell[tabindex=\"0\"]");
  }

  #row(rowIndex: number): HTMLElement | null {
    return this.#con.querySelector<HTMLElement>(`:scope > .grid-row[aria-rowindex="${rowIndex}"]`);
  }

  #findCell(pos: GridPosition): HTMLElement | null {
    const row = this.#row(pos.rowIndex);
    if (row) {
      const exact = row.querySelector<HTMLElement>(`:scope > .cell[aria-colindex="${pos.colIndex}"]`);
      if (exact) return this.#visible(exact);
      const covering = this.#coveringInRow(row, pos.colIndex);
      if (covering) return this.#visible(covering);
    }
    for (let r = pos.rowIndex - 1; r >= 1; r--) {
      const above = this.#row(r);
      if (!above) return null;
      const covering = this.#coveringInRow(above, pos.colIndex);
      if (covering) return r + readInt(covering, "aria-rowspan", 1) > pos.rowIndex ? this.#visible(covering) : null;
    }
    return null;
  }

  #coveringInRow(row: HTMLElement, colIndex: number): HTMLElement | null {
    for (let i = 0; i < row.children.length; i++) {
      const child = row.children[i] as HTMLElement;
      if (!child.hasAttribute("aria-colindex")) continue;
      const start = readInt(child, "aria-colindex", 0);
      if (start <= colIndex && colIndex < start + readInt(child, "aria-colspan", 1)) return child;
    }
    return null;
  }

  #visible(cell: HTMLElement): HTMLElement | null {
    return cell.style.display === "none" ? null : cell;
  }

  #topLeftCell(): HTMLElement | null {
    let first: HTMLElement | null = null;
    let firstPos: GridPosition | null = null;
    this.#con.querySelectorAll<HTMLElement>(`:scope > .grid-row > ${CellFocusTracker.#FOCUSABLE_CELL}`).forEach((cell) => {
      if (cell.style.display === "none") return;
      const pos = positionOf(cell);
      if (!firstPos || pos.rowIndex < firstPos.rowIndex || (pos.rowIndex === firstPos.rowIndex && pos.colIndex < firstPos.colIndex)) {
        first = cell;
        firstPos = pos;
      }
    });
    return first;
  }

  #activeElement(): Element | null {
    return (this.#con.getRootNode() as Document | ShadowRoot).activeElement;
  }
}
