import { GridDataViewModel } from "./grid-data-viewmodel";
import { GridConfig, defaultConfig } from "./grid-config";
import { FacetPredicate } from "./types";
import { applyThemeTokens } from "./themes";
import StandardLayout, { LayoutEvents, CELL_EVENT_NAMES, CellEventName, ScrollAlign } from "./standard-layout";
import GroupedRowLayout from "./grouped-row-layout";
import { WithEvents, EventEmitter, addOrReplaceChildren } from "./mixins";
import { MatchingRuleStore, Matching } from "./match-all";
import { resolveFacetSpan } from "./utils";
import { hoverRectsFor, HoverRect } from "./cell-events";

export type LayoutType = "pivot" | "flat";

// TODO this used to be the entry point, now it's not, so lot of this config
// is not necessary
export { StandardLayout };
export { default as GroupedRowLayout } from "./grouped-row-layout";
export { GridConfig, defaultConfig } from "./grid-config";
export type {
  IColAutoSize,
  IColAutoSizeStrategyMaxCell,
  IColAutoSizeStrategyClampedWidth,
  ColAutoSizeConfig,
  VTrackDef,
  ResolvedVTrackDef,
  GridDataViewModelOptions,
  BaseSliceResult,
  PivotSliceResult,
  FlatSliceResult,
  Theme,
  FacetCellRenderer,
  FacetRendererContext,
  FacetDataContext,
  FacetCellContent,
  FacetDef,
  FacetMeta,
  FacetHeaderRenderer,
  HeaderCellContext as FacetHeaderContext,
  FacetData,
  FlatRowMeta,
  DataViewport,
  FacetPredicate,
  CellPredicate,
  MatchingRuleProps,
  ViewModelMetadata,
  MetadataValue,
  ColumnFacetMetadata,
  RowFacetMetadata,
  HeaderMetadata,
  ValueColumnMetadata,
  ValueRowMetadata,
  ValueCellMetadata,
  ValueCellDataContext,
  ValueFormatter,
} from "./types";
export { Matching, CellMatching } from "./match-all";
export { registerTheme, getTheme } from "./registry";
export { GridDataViewModel, MetaState } from "./grid-data-viewmodel";
export type { ViewModelInitParams } from "./grid-data-viewmodel";
export { PivotDataViewModel } from "./pivot-data-viewmodel";
export { FlattenedDataViewModel, createRowMeta } from "./flattened-data-viewmodel";
export type { BaseViewModel } from "./layout-proto";
export type { LayoutEvents, ViewDataEmptyPayload, ScrollAlign } from "./standard-layout";
export { PVerticalFixture, PHorizontalFixture } from "./fixture-proto";
export type { BaseFixtureViewModel } from "./fixture-proto";
export type { EventEmitter };
export type { PlaceCellFn, PlaceCellOpts, CellClassList, CellRole, CellListenerFn } from "./mixins";
export {
  textRenderer,
  createChartRenderer,
  defaultChartConfig,
  defaultFacetRenderer,
  defaultFacetHeaderRenderer,
  type CellConfig,
  type ChartConfig,
  type CellWithConfigRenderer,
  type CellRenderer,
  type RendererContext,
} from "./cell-renderers";
export {
  blankGridLoadingRenderer,
  type LoadingRenderer,
  type LoadingRendererContext,
} from "./loading-renderers";
export {
  defaultHoverStyleRenderer,
  type CellTarget,
  type CellEventPayload,
  type HoverRect,
  type HoverEffect,
  type HoverStyleRenderer,
  type HoverStyleContext,
  type FixtureSide,
} from "./cell-events";

/**
 * A highlighted area, in the viewmodel's data indexes, both ends inclusive. `hash` matches the one the highlight
 * method returned. A row highlight has `toCol: Infinity`, and a column highlight `toRow: Infinity`.
 */
export type HighlightPayload = {
  hash: string;
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
};

/** Every event the grid raises: the {@link LayoutEvents} plus the highlight events. Listen with `grid.on`. */
export type GridEvents = LayoutEvents & {
  /** A highlight was added. */
  highlightAdded: HighlightPayload;
  /** A highlight was removed, by its `unsub`, by `clearAllHighlights`, or because a new highlight cleared it. */
  highlightRemoved: HighlightPayload;
};

class GridBase {}
const GridWithEvents = WithEvents<GridEvents>()(GridBase);

export type HighlightType = "cell" | "row" | "column" | "range";
/**
 * What a highlight method returns: `[hash, unsub]`, or `null` when the same area is already highlighted.
 * - `hash`: identifies the highlighted area. The same area always gets the same hash. The `highlightAdded` and
 *   `highlightRemoved` payloads carry it, so use it to match an event to your highlight, e.g. to know a later
 *   highlight cleared it.
 * - `unsub`: removes the highlight, schedules a draw and emits `highlightRemoved`. It does nothing if the highlight
 *   was already removed.
 */
export type HighlightResult =[hash: string, unsub: () => void] | null;

function fastHash(str: string): string {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
  }
  return (hash >>> 0).toString(36);
}

/**
 * The grid implementation. It connects a viewmodel to a layout and adds these features on top of the layout:
 * - Draw management: draw now, or once in the next frame when several changes come in together.
 * - State handling: a loading surface while the viewmodel's data is in transit.
 * - Interaction: highlights of cells, ranges, rows and columns, and hover styles.
 * - Matching rules: style or configure cells by their facets or values.
 * - Navigation: scroll to a row or column.
 * - Events: see {@link GridEvents}.
 * - Themes.
 *
 * Highlights: a highlight is a box drawn over the cells, colored by the theme's `--highlight-base-color`. Indexes are
 * in the viewmodel's data, the same as `row` and `col` in a value cell's event payload. Cell, row and column
 * highlights add up with highlights of the same kind; a highlight of another kind clears them, and a range highlight
 * clears all. Adding a highlight emits `highlightAdded`, and `highlightRemoved` for each highlight it clears. The
 * draw is scheduled for the next animation frame.
 */
// TODO: highlights and scrollTo use two different row indexes. Highlights use the index in the viewmodel's data, and
// scrollTo uses the index in the source, which includes offsetTop. They differ with pagination.
export default class Grid extends GridWithEvents {
  #config: GridConfig;
  #data: GridDataViewModel | undefined;
  #layout: StandardLayout;
  #renderCount = 0;
  #highlights: Map<string, [fromRow: number, fromCol: number, toRow: number, toCol: number]> = new Map();
  #ruleStore: MatchingRuleStore;
  #scheduledFrame: number | null = null;
  #mountPoint: HTMLElement;
  #loadingEl: HTMLElement | undefined;

  /**
   * Creates a grid inside `mountPoint`. The constructor:
   * - Merges `config` with `defaultConfig`.
   * - Sets the mount point's `position` to `relative` if its computed `position` is `static`.
   * - Creates the grid's DOM in a shadow root on the mount point, for the kind of viewmodel set by `layoutType`.
   * - Creates the matching rule store that {@link Grid.matchAll} adds rules to. A rule change redraws the grid.
   * - Initializes the grid's event system. See {@link GridEvents}.
   * - Installs the listeners for built-in interactions, such as hover and column resize.
   *
   * @param config - Grid config. Missing fields use `defaultConfig`.
   * @param mountPoint - The element the grid draws into. The grid owns its content. One grid per mount point. It must have a size
   *   of its own: the grid fills it and never sets its height.
   * @param layoutType - `"pivot"` for a `PivotDataViewModel`, `"flat"` for a `FlattenedDataViewModel`. It must match the
   *   kind of viewmodel the grid shows.
   * @param opts - Hooks for frameworks that render into cells.
   * @param opts.onCellRelease - Called when a cell leaves the view, before its element is cleared and reused for
   *   another cell. Use it to unmount a framework root mounted on that element.
   * @param opts.onBeforeMeasure - Called right before the grid measures the size of cells. Use it to flush a
   *   framework's pending renders, so the grid measures the final content.
   */
  constructor(config: Partial<GridConfig>, mountPoint: HTMLElement, layoutType: LayoutType = "pivot", opts?: {
    onCellRelease?: (key: string, cell: HTMLElement) => void;
    onBeforeMeasure?: () => void;
  }) {
    super();
    this.#config = { ...defaultConfig, ...config };
    this.#mountPoint = mountPoint;
    // Absolute against the mount point rather than in flow: `.grid-clip` already fills the host's
    // height, so an in-flow sibling would start a full viewport below the visible area. The mount only
    // needs a positioning context when it has none - callers commonly mount into an `absolute; inset: 0`
    // element, and overwriting that would leave the grid without its dimensions.
    if (getComputedStyle(this.#mountPoint).position === "static") {
      this.#mountPoint.style.position = "relative";
    }


    // TODO[beforeRelease] do it gracefully
    const LayoutClass = layoutType === "flat" ? GroupedRowLayout : StandardLayout;
    this.#layout = new LayoutClass(this.#config, mountPoint, { onCellRelease: opts?.onCellRelease });
    // TODO[beforeRelease] make it part of the layout opts
    if (opts?.onBeforeMeasure) this.#layout.onBeforeMeasure = opts.onBeforeMeasure;

    this.#ruleStore = new MatchingRuleStore(() => this.draw());

    // Forward layout events to Grid
    this.forwardFrom(this.#layout as unknown as EventEmitter<LayoutEvents>, ["renderComplete", "debug_perf:metrics", "viewDataEmpty", "viewModelDataChanged", ...CELL_EVENT_NAMES]);

    this.#setupBuiltInHover();
    this.#setupResizeHandler();
  }

  // The layout keeps cell events paused until something listens. Every subscription path (on, off, the
  // unsubscribe closure returned by on) reports here, so the layout's flags track the listener set.
  /** @internal */
  listenersChanged(event: keyof GridEvents): void {
    if (!(CELL_EVENT_NAMES as readonly string[]).includes(event as string)) return;
    const cellEvent = event as CellEventName;
    if (this.hasListeners(cellEvent)) this.#layout.resumeCellEvent(cellEvent);
    else this.#layout.pauseCellEvent(cellEvent);
  }

  // The out-of-the-box hover is a consumer of the public events and setHover(), nothing more.
  #setupBuiltInHover(): void {
    const effect = this.#config.hoverEffect;
    if (effect === "none") return;
    this.on("cellMouseOver", (payload) => this.setHover(hoverRectsFor(payload, effect)));
    this.on("cellMouseOut", () => this.setHover(null));
  }

  /**
   * Applies a transient tint to rectangles of cells without a redraw. For custom hover styles, see
   * {@link HoverStyleRenderer}.
   * @param rects - The areas to tint, or `null` to clear the tint.
   */
  setHover(rects: HoverRect[] | null): void {
    this.#layout.setHover(rects);
  }

  #setupResizeHandler(): void {
    if (!this.#config.enableResizeUI) return;

    const container = this.#layout.gridContainer;
    const isResizeHandle = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      return target.classList.contains("resize-handle");
    };

    const getResizeTarget = (target: EventTarget | null): HTMLElement | null => {
      if (!(target instanceof HTMLElement)) return null;
      return target.closest<HTMLElement>("[data-cell-resize-target='1']");
    };

    const getVisibleLeafColumns = (rangeStart: number, rangeEnd: number): number[] => {
      const leafLevel = this.#layout.data!.numColFacetLevels - 1;
      const leafCells = container.querySelectorAll<HTMLElement>(
        `[data-cell-type='column-facet'][data-level='${leafLevel}']`
      );

      const visibleCols: number[] = [];
      leafCells.forEach(cell => {
        const col = parseInt(cell.dataset.col!, 10);
        if (col >= rangeStart && col <= rangeEnd) {
          visibleCols.push(col);
        }
      });

      return visibleCols.sort((a, b) => a - b);
    };

    container.addEventListener("mousedown", (e: MouseEvent) => {
      if (!isResizeHandle(e.target)) return;
      const cell = getResizeTarget(e.target);
      if (!cell) return;

      const region = cell.dataset.cellRegion as "left" | "center" | "right";
      const startX = e.clientX;

      type ResizeController = ReturnType<StandardLayout["changeLeafColWidth"]>;
      const resizeControllers: { idx: number; ctrl: ResizeController }[] = [];
      const createControllers: (() => void)[] = [];
      let totalColCount = 1;

      if (region === "center") {
        const level = parseInt(cell.dataset.level!, 10);
        // See the diagram in the comment on standard-layout.ts
        // since for facets level < leaf levels, columns are merged (by applying colspan), rightPtr contains the right
        // most index of the merged column facet value from the data view model.
        const rightPtr = parseInt(cell.dataset.col!, 10);

        // column facets level = leaf levels provides header cells for data cells. These two essentially create a standard table.
        // Column facets level < leaf levels create hierarchy/nesting and spans over multiple leaf level columns.
        // Here we find out : for a given level and value of column facet what are the leaf level columns over which the
        // column facet spans. This would contain columns that are in viewport and that are invisible and not in dom
        // because of virtualization
        const leafLevel = this.#layout.data!.numColFacetLevels - 1;
        const fullRange = level < leafLevel
          ?  resolveFacetSpan(this.#layout.data!.columnFacets, level, rightPtr)
          : [rightPtr, rightPtr];
        totalColCount = fullRange[1] - fullRange[0] + 1;

        // Find out out of all leaf level nodes over which the column being dragged spans, which columns are in dom
        const visibleCols = getVisibleLeafColumns(fullRange[0], fullRange[1]);
        // TODO for cells that are not currently in dom atm, but would appear in dom as we scroll / reduce size of columns
        //      we need to update the change in size of columns to be considered as they appears on the dom

        for (const colIdx of visibleCols) {
          createControllers.push(() => resizeControllers.push({ idx: colIdx, ctrl: this.#layout.changeLeafColWidth(colIdx) }));
        }
      } else if (region === "left" && (e.target as HTMLElement).dataset.groupTrackResize === "1") {
        const numLeftFixtures = this.#layout.numLeftFixedTracks - this.#layout.data!.numRowFacetLevels;
        const numRowFacetLevels = this.#layout.data!.numRowFacetLevels;
        totalColCount = numRowFacetLevels;
        for (let i = 0; i < numRowFacetLevels; i++) {
          const trackIndex = numLeftFixtures + i;
          createControllers.push(() => resizeControllers.push({ idx: trackIndex, ctrl: this.#layout.changeLeftStickyTrackWidth(trackIndex) }));
        }
      } else if (region === "left") {
        const trackIndex = parseInt(cell.dataset.leftStickyTrackIndex!, 10);
        createControllers.push(() => resizeControllers.push({ idx: trackIndex, ctrl: this.#layout.changeLeftStickyTrackWidth(trackIndex) }));
      } else if (region === "right") {
        const trackIndex = parseInt(cell.dataset.rightStickyTrackIndex!, 10);
        createControllers.push(() => resizeControllers.push({ idx: trackIndex, ctrl: this.#layout.changeRightStickyTrackWidth(trackIndex) }));
      }

      if (createControllers.length === 0) return;

      // Defer controller creation to the first mousemove. Creating controllers eagerly on mousedown
      // mutates gridTemplateColumns (override set + #applyColumnTemplate), and the cancel on mouseup
      // mutates it again. These two mutations on a no-drag click cause a browser relayout that
      // breaks dblclick detection. By deferring, single clicks cause zero template mutations.
      let didDrag = false;
      const onMouseMove = (moveEvent: MouseEvent) => {
        if (!didDrag) {
          didDrag = true;
          for (const fn of createControllers) fn();
        }
        container.style.cursor = "col-resize";
        const deltaX = moveEvent.clientX - startX;
        const lastPerColDelta = (region === "right" ? -deltaX : deltaX) / totalColCount;
        resizeControllers.forEach(c => c.ctrl.byDelta(lastPerColDelta));
      };

      const onMouseUp = () => {
        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
        container.style.cursor = "";

        if (didDrag) {
          resizeControllers.forEach(c => c.ctrl.commit());
          this.#layout.suppressNextCellClick();
          this.draw();
        }
      };

      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);

      e.preventDefault();
    });

    container.addEventListener("dblclick", (e: MouseEvent) => {
      if (!isResizeHandle(e.target)) return;
      const cell = getResizeTarget(e.target);
      if (!cell) return;

      const region = cell.dataset.cellRegion as "left" | "center" | "right";

      if (region === "left" && (e.target as HTMLElement).dataset.groupTrackResize === "1") {
        const numLeftFixtures = this.#layout.numLeftFixedTracks - this.#layout.data!.numRowFacetLevels;
        const numRowFacetLevels = this.#layout.data!.numRowFacetLevels;
        for (let i = 0; i < numRowFacetLevels; i++) {
          this.#layout.autofitLeftStickyTrackWidth(numLeftFixtures + i);
        }
        this.draw();
      } else if (region === "left") {
        const trackIndex = parseInt(cell.dataset.leftStickyTrackIndex!, 10);
        this.#layout.autofitLeftStickyTrackWidth(trackIndex);
        this.draw();
      } else if (region === "right") {
        const trackIndex = parseInt(cell.dataset.rightStickyTrackIndex!, 10);
        this.#layout.autofitRightStickyTrackWidth(trackIndex);
        this.draw();
      } else if (region === "center") {
        const leafLevel = this.#layout.data!.numColFacetLevels - 1;
        if (parseInt(cell.dataset.level!, 10) !== leafLevel) return;
        const colIdx = parseInt(cell.dataset.col!, 10);
        this.#layout.autofitLeafColWidth(colIdx);
        this.draw();
      }
    });

    container.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.defaultPrevented || !e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      const cell = e.target as HTMLElement;
      if (cell.dataset.cellType !== "column-facet") return;
      if (parseInt(cell.dataset.level!, 10) !== this.#layout.data!.numColFacetLevels - 1) return;
      e.preventDefault();
      const ctrl = this.#layout.changeLeafColWidth(parseInt(cell.dataset.col!, 10));
      ctrl.byDelta(e.key === "ArrowRight" ? this.#config.keyboardResizeStep : -this.#config.keyboardResizeStep);
      ctrl.commit();
      this.draw();
    });
  }

  // TODO[beforeRelease] all the other methods are call as setData() ; here also do the same. Remove the pattern setter
  // pattern. So is getData() below
  /**
   * Sets the viewmodel that provides data for rendering. After setting, call `draw()` to trigger  render.
   */
  set data(value: GridDataViewModel) {
    this.#data = value;
    if (value.isDataLoaded()) this.#layout.setData(value);
  }

  /** Returns the current viewmodel, or `undefined` if none has been set. */
  get data(): GridDataViewModel | undefined {
    return this.#data;
  }

  /** The container the grid tracks are rendered onto - the element that carries the theme's CSS custom properties. The grid sets the theme's tokens here when it is created. Set style tokens (e.g. `--cell-padding-y`) on it to override theme values. Tokens can also be changed at any time, e.g. a color on interaction: a color applies at once, and a token that changes size, such as padding, applies on the next redraw. */
  get trackSurfaceContainer(): HTMLElement {
    return this.#layout.gridContainer;
  }

  // TODO[beforeRelease] usage pattern
  /**
   * Schedules a draw on the next animation frame. Multiple calls before the frame fires are coalesced into a single
   * render.
   *
   * Use it when several changes can come before the next frame, such as from event handlers or a sequence of state
   * updates, so the grid draws once. Use `draw()` instead when the cells must be up to date right after the call,
   * e.g. to read their size.
   */
  scheduleDraw(): void {
    if (this.#scheduledFrame !== null) return;
    this.#scheduledFrame = requestAnimationFrame(() => this.draw());
  }

  /** Creates a [Matching](/docs/renderer/match-all) builder that targets facet cells matching the predicate. Chain `.matchAll()` to add more predicates, then `.style()` or `.prop()` to apply effects. */
  matchAll(predicate: FacetPredicate): Matching {
    return new Matching(this.#ruleStore, [{ type: "facet", predicate }]);
  }

  /**
   * Draws the grid now, synchronously, and emits `renderComplete`. Throws if `data` has not been set. While the
   * viewmodel's data is in transit (`isDataLoaded()` is `false`), the grid shows the loading surface instead .
   * Cancels a draw pending from `scheduleDraw`.
   */
  draw(): void {
    if (this.#scheduledFrame !== null) {
      cancelAnimationFrame(this.#scheduledFrame);
      this.#scheduledFrame = null;
    }
    if (!this.#data) throw new Error("Data is not set!");

    if (!this.#data.isDataLoaded()) {
      this.#showLoading();
      this.emit("viewDataEmpty", { reason: "no-data" });
      return;
    }

    this.#hideLoading();
    if (this.#layout.data !== this.#data) this.#layout.setData(this.#data);


    const startTime = performance.now();
    this.#renderCount++;

    this.#layout.setMatchingRules(this.#ruleStore.rules);
    const viewModel = this.#layout.calculateViewModel();
    this.#layout.render(viewModel, { t1: startTime });
  }

  // The container is built on first use and kept for the life of the grid: `config.loadingRenderer` may
  // hand it to a framework (a React root binds to the element), so it must not be recreated per draw.
  #showLoading(): void {
    this.#layout.collapseScrollArea();
    this.#layout.gridContainer.setAttribute("aria-busy", "true");

    if (this.#loadingEl) {
      this.#loadingEl.style.display = "block";
      return;
    }

    this.#loadingEl = document.createElement("div");
    Object.assign(this.#loadingEl.style, {
      position: "absolute",
      inset: "0",
      overflow: "hidden",
      zIndex: "1",
      display: "block",
    });
    applyThemeTokens(this.#loadingEl, this.#config.theme);
    this.#mountPoint.shadowRoot!.appendChild(this.#loadingEl);

    const content = this.#config.loadingRenderer({ container: this.#loadingEl });
    if (content !== undefined) addOrReplaceChildren(this.#loadingEl, content);
  }

  #hideLoading(): void {
    if (this.#loadingEl) this.#loadingEl.style.display = "none";
  }

  #makeHighlightId(fromRow: number, fromCol: number, toRow: number, toCol: number): string {
    const r = (v: number) => v === Infinity ? "inf" : String(v);
    return `${r(fromRow)};${r(toRow)};${r(fromCol)};${r(toCol)}`;
  }

  #getHighlightType(fromRow: number, fromCol: number, toRow: number, toCol: number): HighlightType {
    if (fromRow === toRow && fromCol === toCol) return "cell";
    if (fromCol === 0 && toCol === Infinity) return "row";
    if (fromRow === 0 && toRow === Infinity) return "column";
    return "range";
  }

  #getCurrentHighlightType(): HighlightType | null {
    const first = this.#highlights.values().next().value;
    if (!first) return null;
    return this.#getHighlightType(first[0], first[1], first[2], first[3]);
  }

  #resolveConflictsAndAddHighlight(fromRow: number, fromCol: number, toRow: number, toCol: number): {
    id: string;
    hash: string;
    isDuplicate: boolean;
    removed: HighlightPayload[];
    added: HighlightPayload[]
  } {
    const newType = this.#getHighlightType(fromRow, fromCol, toRow, toCol);
    const currentType = this.#getCurrentHighlightType();
    const id = this.#makeHighlightId(fromRow, fromCol, toRow, toCol);
    const hash = fastHash(id);

    if (this.#highlights.has(id)) {
      return { id, hash, isDuplicate: true, removed: [], added: [] };
    }

    const removed: HighlightPayload[] = [];

    // if range highlight: then all previous highlights are cleared including range
    // if cell highlight: only keep if previous highlight is cell
    // if col highlight: only keep if previous highlight is col
    // if row highlight: only keep if previous highlight is row
    if (newType === "range" || (currentType && currentType !== newType)) {
      for (const [existingId, highlight] of this.#highlights) {
        removed.push({ hash: fastHash(existingId), fromRow: highlight[0], fromCol: highlight[1], toRow: highlight[2], toCol: highlight[3] });
      }
      this.#highlights.clear();
    }

    this.#highlights.set(id, [fromRow, fromCol, toRow, toCol]);
    const added: HighlightPayload[] = [{ hash, fromRow, fromCol, toRow, toCol }];
    return { id, hash, isDuplicate: false, removed, added };
  }

  #raiseHighlightEvents(result: { removed: HighlightPayload[]; added: HighlightPayload[] }): void {
    for (const r of result.removed) {
      this.emit("highlightRemoved", r);
    }
    for (const a of result.added) {
      this.emit("highlightAdded", a);
    }
  }

  #syncHighlightsToLayout(): void {
    const highlightsArray = Array.from(this.#highlights.values());
    this.#layout.viewModelProposal({ highlights: highlightsArray });
  }

  /** Highlights one cell. See {@link Grid} for how highlights work. */
  highlightCellByDataIndex(row: number, col: number): HighlightResult {
    const result = this.#resolveConflictsAndAddHighlight(row, col, row, col);
    if (result.isDuplicate) return null;

    this.#syncHighlightsToLayout();
    this.scheduleDraw();
    this.#raiseHighlightEvents(result);

    return [result.hash, () => {
      if (!this.#highlights.has(result.id)) return;
      this.#highlights.delete(result.id);
      this.#syncHighlightsToLayout();
      this.scheduleDraw();
      this.#raiseHighlightEvents({ removed: result.added, added: [] });
    }];
  }

  /** Highlights a rectangle of cells. The corners can be passed in any order. See {@link Grid} for how highlights work. */
  highlightRangeByDataIndex(fromRow: number, fromCol: number, toRow: number, toCol: number): HighlightResult {
    // Normalize to ensure from <= to
    const normFromRow = Math.min(fromRow, toRow);
    const normFromCol = Math.min(fromCol, toCol);
    const normToRow = Math.max(fromRow, toRow);
    const normToCol = Math.max(fromCol, toCol);

    const result = this.#resolveConflictsAndAddHighlight(normFromRow, normFromCol, normToRow, normToCol);
    if (result.isDuplicate) return null;

    this.#syncHighlightsToLayout();
    this.scheduleDraw();
    this.#raiseHighlightEvents(result);

    return [result.hash, () => {
      if (!this.#highlights.has(result.id)) return;
      this.#highlights.delete(result.id);
      this.#syncHighlightsToLayout();
      this.scheduleDraw();
      this.#raiseHighlightEvents({ removed: result.added, added: [] });
    }];
  }

  /** Highlights a whole column. See {@link Grid} for how highlights work. */
  highlightColumnByDataIndex(colIndex: number): HighlightResult {
    const result = this.#resolveConflictsAndAddHighlight(0, colIndex, Infinity, colIndex);
    if (result.isDuplicate) return null;

    this.#syncHighlightsToLayout();
    this.scheduleDraw();
    this.#raiseHighlightEvents(result);

    return [result.hash, () => {
      if (!this.#highlights.has(result.id)) return;
      this.#highlights.delete(result.id);
      this.#syncHighlightsToLayout();
      this.scheduleDraw();
      this.#raiseHighlightEvents({ removed: result.added, added: [] });
    }];
  }

  /** Highlights a whole row. See {@link Grid} for how highlights work. */
  highlightRowByDataIndex(rowIndex: number): HighlightResult {
    const result = this.#resolveConflictsAndAddHighlight(rowIndex, 0, rowIndex, Infinity);
    if (result.isDuplicate) return null;

    this.#syncHighlightsToLayout();
    this.scheduleDraw();
    this.#raiseHighlightEvents(result);

    return [result.hash, () => {
      if (!this.#highlights.has(result.id)) return;
      this.#highlights.delete(result.id);
      this.#syncHighlightsToLayout();
      this.scheduleDraw();
      this.#raiseHighlightEvents({ removed: result.added, added: [] });
    }];
  }

  /**
   * Scrolls to a row or column. A row index counts all rows in the source (`0` to `totalRows - 1`), including rows
   * the viewmodel does not hold, so with pagination it is the cell event's `row` plus the viewmodel's `offsetTop`.
   * A column index is the same as in the viewmodel's data. Throws if `data` has not been set, or if the grid has not
   * been drawn yet, because scrolling uses the sizes measured in the last render.
   * @param axis - Which axis to scroll.
   * @param absoluteIndex - The row or column to scroll to.
   * @param align - Where the row or column ends up. See {@link ScrollAlign}. Default: `"start"`.
   */
  scrollTo(axis: "row" | "column", absoluteIndex: number, align: ScrollAlign = "start"): void {
    if (!this.#data) throw new Error("Data is not set!");
    if (axis === "row") {
      this.#layout.scrollToRow(absoluteIndex, align);
    } else {
      this.#layout.scrollToCol(absoluteIndex, align);
    }
  }

  /**
   * Sets the width of a data column in pixels and draws the grid, as a drag on its resize handle does. The column must
   * be in view. Use it to offer a resize without dragging, e.g. from a header menu. WCAG 2.2 criterion 2.5.7 (Dragging
   * Movements, level AA) requires that a column resized by dragging can also be resized with single clicks.
   * @param col - The column, as in the viewmodel's data.
   * @param width - The new width in pixels.
   */
  setColumnWidth(col: number, width: number): void {
    const ctrl = this.#layout.changeLeafColWidth(col);
    ctrl.byAbsValue(width);
    ctrl.commit();
    this.draw();
  }

  /**
   * Fits the width of a data column to its content and draws the grid, as a double click on its resize handle does.
   * The column must be in view. With {@link setColumnWidth}, it lets a header menu or button resize columns without
   * dragging, as WCAG 2.2 criterion 2.5.7 requires.
   * @param col - The column, as in the viewmodel's data.
   */
  autofitColumn(col: number): void {
    this.#layout.autofitLeafColWidth(col);
    this.draw();
  }

  /** Removes all highlights and emits `highlightRemoved` for each. See {@link Grid} for how highlights work. */
  clearAllHighlights(): void {
    const removed: HighlightPayload[] = [];
    for (const [id, [fromRow, fromCol, toRow, toCol]] of this.#highlights) {
      removed.push({ hash: fastHash(id), fromRow, fromCol, toRow, toCol });
    }
    this.#highlights.clear();
    this.#syncHighlightsToLayout();
    this.scheduleDraw();
    this.#raiseHighlightEvents({ removed, added: [] });
  }
}

export { Grid };
