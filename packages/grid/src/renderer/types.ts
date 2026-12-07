import { CellRenderer } from "./cell-renderers";
import { ProjectionState, DataSchema } from "../datamodel/types";
import { GridDataViewModel } from "./grid-data-viewmodel";
import { GridConfig } from "./grid-config";
import { CellListenerFn, PlaceCellFn } from "./mixins";
import PFixture from "./fixture-proto";

export type Theme = Record<string, string | number>;

export type GridWin = Window & {
  __dataflow_grid__: {
    themes: Map<string, Theme>;
  };
};

/**
 * Facet values for one axis, stored level-major: `facetData[level][index]` is the value at facet level `level` for column or row `index`. Level 0 is the outermost level. Used for both `columnFacets` and `rowFacets`.
 *
 * A value that applies to several consecutive indexes is repeated at each of them; it is not written once. `null` means the entry has no value at that level, which is how a parent-only entry such as a subtotal is expressed, and in a flat table's row facet how a data row without a group label is expressed. How a consumer renders repeated values and `null` (for example merging or spanning cells) is up to the consumer.
 *
 * Example - row facets with two levels, region over country. Index 0 is the Europe subtotal, indexes 1 and 2 are its countries:
 * ```
 * rowFacets = [
 *   ["Europe", "Europe",  "Europe", "N. America", "N. America"],   // level 0
 *   [null,     "Germany", "France", null,         "USA"       ],   // level 1
 * ]
 * ```
 */
export type FacetData = (string | null)[][];

/**
 * A rectangular range over the viewmodel's `data`, in column (`x`) and row (`y`) indexes. The indexes are relative to the data the viewmodel holds: row `0` is the first row of the held block, not the first row of the database. `x0` and `y0` are inclusive, `x1` and `y1` are exclusive.
 */
export interface DataViewport {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Per-row state of a flat table, one per row:
 * - `depth`: 0 for a top-level row, one more per nesting level, up to 15.
 * - `isExpanded`: `true` on a row whose children are currently shown.
 * - `isLeaf`: `true` on a row that cannot be expanded, because it has nothing beneath it.
 *
 * Absent for pivot grids.
 */
export interface FlatRowMeta {
  depth: number;
  isLeaf: boolean;
  isExpanded: boolean;
}

/**
 * Data for the viewport defined by x0-x1 (columns) and y0-y1 (rows). The viewmodel decides which data to include. This is called a slice.
 */
export interface BaseSliceResult {
  /** Total number of rows in the viewmodel (not just the slice). */
  numRows: number;
  /** Total number of columns in the viewmodel (not just the slice). */
  numCols: number;
  /** Number of rows in this slice. */
  sliceNumRows: number;
  /** Number of columns in this slice. */
  sliceNumCols: number;
  /**
   * Column facet values for the sliced columns, transposed from the viewmodel's storage. The viewmodel stores facets as `colFacets[level][colIndex]`; the slice transposes them to `columnFacets[colIndex][level]` (grouped per column).
   *
   * Example - viewmodel with 2 levels, 4 columns:
   * ```
   * colFacets = [["Q1","Q1","Q2","Q2"], ["revenue","cost","revenue","cost"]]
   * ```
   * Slice for columns 1-2:
   * ```
   * columnFacets = [["Q1","cost"], ["Q2","revenue"]]
   * ```
   *
   * Absent when the slice is empty.
   */
  columnFacets?: (string | null)[][];
  /** Column-major data for the sliced range: `data[colIndex][rowIndex]`. Absent when the slice is empty. */
  data?: any[][];
}

/**
 * Slice result for pivot grids. Extends `BaseSliceResult` with multi-level row facets.
 */
export interface PivotSliceResult extends BaseSliceResult {
  /**
   * Row facet values for the sliced rows, transposed from the viewmodel's storage. The viewmodel stores row facets as `rowFacets[level][rowIndex]`; the slice transposes them to `rowFacets[rowIndex][level]` (grouped per row). A value shared by consecutive rows is repeated on each of them, and `null` means the row has no value at that level, such as a subtotal row. See `FacetData`.
   *
   * Example - viewmodel with 2 levels, 3 rows (Europe subtotal, Europe/Germany, North America/USA):
   * ```
   * rowFacets = [["Europe","Europe","North America"], [null,"Germany","USA"]]
   * ```
   * Slice for rows 0-2:
   * ```
   * rowFacets = [["Europe",null], ["Europe","Germany"], ["North America","USA"]]
   * ```
   */
  rowFacets: (string | null)[][];
}

/**
 * Slice result for flat tables. Extends `BaseSliceResult` with single-level row facets and per-row metadata.
 */
export interface FlatSliceResult extends BaseSliceResult {
  /** Row labels for the sliced rows, `null` where a row has no label. Which rows carry a label is up to whoever builds the viewmodel. Single level, so no transposition - same shape as the viewmodel's storage. */
  rowFacets: (string | null)[];
  /** Unpacked row metadata for the sliced rows. */
  rowMeta: FlatRowMeta[];
}

/**
 * Fields shared by every column sizing strategy. Use one of the concrete strategy types through `ColAutoSizeConfig` rather than this interface directly.
 */
export interface IColAutoSize {
  /** Which sizing strategy applies. Picks the concrete type: `"max-cell"`, `"clamped-width"` or `"static"`. */
  strategy: "max-cell" | "clamped-width" | "static";
  /** When `true`, the column's header cells do not contribute to its content-based width, so a long header label cannot widen the column; the label truncates instead. For `"clamped-width"` the min/max bounds are then also not applied to the header cell. No effect under `"static"`. */
  excludeColumnFacets?: boolean;
}

/**
 * Content-sized column. The width follows the widest visible cell, header cells included unless `excludeColumnFacets` is set.
 *
 * How the width behaves while scrolling is decided by `GridConfig.columnAutosizingStrategyOnScroll`: with `"max-seen"` the column keeps the widest width seen so far and only grows; with `"dynamic"` it is re-measured every frame and may shrink when wide content scrolls out.
 */
export interface IColAutoSizeStrategyMaxCell extends IColAutoSize {
  strategy: "max-cell";
}

/**
 * Fixed-width column. No content measurement takes place; the column becomes a CSS grid track of `width` in `unit`.
 *
 * Static sizing is all or nothing. If any data column, row facet or vertical fixture uses it, every other data column and row facet becomes `{ strategy: "static", width: 1, unit: "fr" }`, because fixed and content-measured tracks cannot share one grid.
 *
 * ```ts
 * { strategy: "static", width: 120, unit: "px" }  // exactly 120px
 * { strategy: "static", width: 2, unit: "fr" }    // twice the share of a 1fr column
 * { strategy: "static", width: 25, unit: "%" }    // a quarter of the grid width
 * ```
 */
export interface IColAutoSizeStrategyStatic extends IColAutoSize {
  strategy: "static";
  /** The track size, in `unit`. */
  width: number;
  /** CSS unit for `width`: `"px"` for an absolute width, `"fr"` for a share of the free space, `"%"` for a share of the grid width. */
  unit: "%" | "fr" | "px";
}

/**
 * Content-sized column with optional bounds. Sizes like `"max-cell"`, then clamps the result between `minWidthInPx` and `maxWidthInPx`. Both bounds are optional; with neither set it behaves like `"max-cell"`.
 *
 * The layout also switches a column to this strategy once the user resizes it by hand, so the width the user chose is kept instead of being re-measured.
 *
 * ```ts
 * { strategy: "clamped-width", minWidthInPx: 100, maxWidthInPx: 400 }
 * { strategy: "clamped-width", maxWidthInPx: 240 }  // never wider than 240px, may be narrower
 * ```
 */
export interface IColAutoSizeStrategyClampedWidth extends IColAutoSize {
  strategy: "clamped-width";
  /** Upper bound in pixels. Content wider than this is truncated. */
  maxWidthInPx?: number;
  /** Lower bound in pixels. The column is at least this wide even when its content is narrower. */
  minWidthInPx?: number;
}

/**
 * Column sizing configuration. One of:
 * - `"max-cell"` - content-sized
 * - `"clamped-width"` - content-sized within min/max pixel bounds
 * - `"static"` - fixed width in `px`, `fr` or `%`, all or nothing across the grid
 */
export type ColAutoSizeConfig =
  | IColAutoSizeStrategyMaxCell
  | IColAutoSizeStrategyClampedWidth
  | IColAutoSizeStrategyStatic;

/**
 * Turns a raw cell value into the text a cell renderer receives. Return `undefined` to keep the raw value, or `null` to hand the renderer an empty value. `ctx` gives the cell's coordinates and the viewmodel, so a formatter can look up metadata or neighbouring values.
 *
 * @example
 * ```ts
 * // currency for one column, set on its VTrackDef
 * const money: ValueFormatter<number> = (val) =>
 *   val == null ? null : val.toLocaleString("en-US", { style: "currency", currency: "USD" });
 *
 * // a default for every column, set on the deepest column facet level;
 * // formats numbers and leaves everything else untouched
 * const numbersOnly: ValueFormatter = (val) =>
 *   typeof val === "number" ? val.toFixed(2) : undefined;
 *
 * const options: GridDataViewModelOptions = {
 *   vTrackDefs: [{}, { valueFormatter: money }],
 *   facetDefs: { row: [], col: [{ valueFormatter: numbersOnly }], axis: "col" },
 * };
 * ```
 * TODO[doc]
 * @see [Grid value formatter](../../docs/reference/grid-value-formatter.md)
 */
export type ValueFormatter<T = any> = (val: T, ctx: ValueCellDataContext) => string | null | undefined;

/**
 * Rendering configuration for one vertical track, i.e. one column of data cells. `GridDataViewModelOptions.vTrackDefs[col]` configures column `col` of the viewmodel's `data`. Every field is optional.
 *
 * A track is the lowest level of column. Column facets may group several tracks under a shared header (e.g. "Q1" spanning "revenue" and "cost"), but this configuration does not apply to the group; it applies only to the lowest level, the track.
 * @typeParam T - The type of the values in this column, as passed to `renderer`, `valueFormatter` and `sampleData`.
 */
export interface VTrackDef<T = any> {
  /** A cell content renderer */
  renderer?: CellRenderer<T>;
  /** Row height in pixels for this column. By default the layout measures the content height. Set it only when the content height cannot be measured. The tallest column wins for the whole grid. */
  cellHeight?: number;
  /** Representative value the layout renders off-screen to measure cell height and content width. Only use it when the first row is not representative, e.g. a sparkline column whose first value is empty. */
  sampleData?: T;
  /** Column width strategy. */
  colSize?: ColAutoSizeConfig;
  /** Optional formatter for this column's values. The viewmodel only stores it; the consumer decides when to apply it. For example: The grid's layout applies it to each data cell and hands the result to `renderer` in place of the raw value, which stays available as `ctx.rawValue`. */
  valueFormatter?: ValueFormatter<T>;
}

type El = HTMLElement | HTMLElement[] | string;

/**
 * DOM-side context passed to a `FacetCellRenderer`: where to draw and how to trigger a redraw.
 */
export interface FacetRendererContext {
  /** Redraws the grid with the given viewmodel. Call it after changing state in response to user input, for example after flagging a row as loading in `metaState`, so the change shows at once. */
  render: (viewModel: GridDataViewModel) => void;
  /** The grid cell element. Style it to affect the whole cell. */
  cell: HTMLElement;
  /** The slot element inside `cell` that the returned content is placed into. Style it to affect only the content area. */
  container: HTMLElement;
  /** Adds a DOM listener on the cell. See {@link CellListenerFn}. */
  on: CellListenerFn;
}

/**
 * Data-side context passed to a `FacetCellRenderer`: which facet cell is being drawn.
 */
export interface FacetDataContext {
  /** The viewmodel the cell belongs to. */
  viewModel: GridDataViewModel;
  /** Facet values of this column or row across every level, so `path[level]` is this cell's own value and `path.slice(0, level)` its ancestors. In a grouped flat table, the group path from the root group down to this row. */
  path: (string | null)[];
  /** The facet level of the cell. */
  level: number;
  /** The column or row index the cell starts at. A cell that spans several consecutive indexes reports the first one. */
  index: number;
  /** Grouping state of the row. Present only for grouped flat tables. */
  flatMeta?: FlatRowMeta;
  /** Identifies the cell across render cycles, as `RendererContext.key` does for data cells. */
  key: string;
}

/**
 * Three-slot content for a facet or header cell, laid out side by side: an optional `left` slot, the `content` slot, and an optional `right` slot. Use it to place icons beside the label, such as an expand chevron on the left or a sort indicator on the right. Each slot takes a string (set as HTML), an element, or an array of elements.
 */
export interface FacetCellContent {
  left?: El;
  content: El;
  right?: El;
}

// when the renderer takes ownership of the container element (framework like react createRoot rendering)
// it returns undefined (void) from the renderer
/**
 * Draws one facet value cell, i.e. a header cell showing a dimension value such as "Europe" or "Q1". Receives the value, the data context and the DOM context, and returns what to put in the cell: a `FacetCellContent` for slotted content, a string (set as HTML), an element or an array of elements, or `void` when the renderer has rendered into `ctx.container` itself.
 *
 * @example
 * ```ts
 * // an expand/collapse chevron before the label, driven by the level's projection state
 * const groupFacet: FacetCellRenderer = (value, dataCtx, ctx) => {
 *   const meta = dataCtx.viewModel.facetDefs.row[dataCtx.level].meta;
 *   const open = meta?.projectionState === ProjectionState.PROJECTED
 *     || (meta?.projectionState === ProjectionState.SOME_PROJECTED && meta.projectedValues.has(value));
 *   const chevron = document.createElement("span");
 *   chevron.textContent = open ? "▾" : "▸";
 *   chevron.addEventListener("click", () => toggle(dataCtx.path.slice(0, dataCtx.level + 1)));
 *   return { left: chevron, content: value };
 * };
 *
 * const options: GridDataViewModelOptions = {
 *   facetDefs: { row: [{ text: "Region", trackRenderer: groupFacet }], col: [], axis: "col" },
 * };
 * ```
 */
export type FacetCellRenderer<T = string> = (
  data: T,
  dataCtx: FacetDataContext,
  ctx: FacetRendererContext
) => FacetCellContent | El | void;

/**
 * Context passed to a `FacetHeaderRenderer`: which header cell is being drawn, where to draw it and how to trigger a redraw.
 */
export interface HeaderCellContext {
  /** The viewmodel being used currently */
  viewModel: GridDataViewModel;
  /**
   * The header row the cell sits in, counted from the top.
   * - Column facet header: one header row per level, so this equals its facet level.
   * - Row facet header: all of them sit side by side in the same header row, so this is the same for every level.
   *   To know the level, create one renderer per row facet level.
   */
  level: number;
  /** Identifies the cell across render cycles, as `RendererContext.key` does for data cells. */
  key: string;
  /** The grid cell element. Style it to affect the whole cell. */
  cell: HTMLElement;
  /** The slot element inside `cell` that the returned content is placed into. Style it to affect only the content area. */
  container: HTMLElement;
  /** Redraws the grid with the given viewmodel. Call it after changing state in response to user input so the change shows at once. */
  render: (viewModel: GridDataViewModel) => void;
  /** Adds a DOM listener on the cell. See {@link CellListenerFn}. */
  on: CellListenerFn;
}

// when the renderer takes ownership of the container element (framework like react createRoot rendering)
// it returns undefined (void) from the renderer
/**
 * Draws one facet header cell, i.e. the corner cell that labels a facet level, such as "Region" or "Quarter". Receives the level's `text` and the context, and returns what to put in the cell: a `FacetCellContent` for slotted content, a string (set as HTML), an element or an array of elements, or `void` when the renderer has rendered into `ctx.container` itself.
 *
 * @example
 * ```ts
 * // label with a sort indicator on the right; the field is bound per level, not read from ctx.level
 * const sortableHeader = (field: string): FacetHeaderRenderer => (text, ctx) => {
 *   const icon = document.createElement("span");
 *   icon.textContent = sortState.get(field) === "asc" ? "▲" : "▼";
 *   icon.addEventListener("click", () => toggleSort(field));
 *   return { content: text, right: icon };
 * };
 *
 * const options: GridDataViewModelOptions = {
 *   facetDefs: { row: [{ text: "Region", headerRenderer: sortableHeader("region") }], col: [], axis: "col" },
 * };
 * ```
 */
export type FacetHeaderRenderer = (
  text: string,
  ctx: HeaderCellContext
) => FacetCellContent | string | HTMLElement | HTMLElement[] | void;

/**
 * Projection state of a pivot facet level, produced by the pivot datamodel. Tells the header renderer whether the level is projected (filtered to a subset of values) and which values are kept.
 */
export interface FacetMeta {
  /**
   * Whether the values at this level are expanded to the level below. This supports arbitrary nesting: each value can be
   * expanded or collapsed on its own, so different branches can be open to different depths.
   *
   * Example - rows by region, then country:
   * ```
   * ▾ Europe          Europe expanded: its countries are shown
   *     Germany
   *     France
   * ▸ Asia            Asia collapsed: its countries are not fetched
   * ```
   * The region level is `SOME_PROJECTED`, with `projectedValues = {"Europe"}`. With both regions expanded it would be
   * `PROJECTED`, and with neither `NOT_PROJECTED`. When the axis has no projection configured, every level is shown in full
   * and the state is `PROJECTION_NOT_CONFIGURED`.
   */
  projectionState: ProjectionState;
  /** The values that are expanded when `projectionState` is `SOME_PROJECTED`. Empty for the other states. */
  projectedValues: Set<string>;
}

// TODO: the header row height is measured with the placeholder label "Mgy$123,456" in the column facet cell and the
// column facet header, not with the real labels. A real label that renders taller, such as one that wraps, does not
// fit the row.
/**
 * Rendering configuration for one facet level: a header row above the data (column facet) or a header column to the left of it (row facet).
 */
export interface FacetDef {
  /** Label for the level, rendered in the corner header cell by `headerRenderer`. Also used as the dimension name in matching rules when `facetField` is absent. */
  text: string;
  /** Name of the field in the source for this level, used by matching rules. When absent or `null`, `text` is used instead, so set it only when the label differs from the field name, e.g. `text: "Region"` with `facetField: "region"`. */
  facetField?: string | null;
  /** Renders the level's header cell in the corner area (e.g. "Region"). */
  headerRenderer: FacetHeaderRenderer;
  /** Renders each facet value cell on this level (e.g. "Europe", "Germany"). */
  trackRenderer: FacetCellRenderer;
  /** Metadata about this facet level. */
  meta?: FacetMeta;
  /**
   * Marks a level that is not a real dimension, so it gets no header label in the corner. Its values are still drawn.
   * For example, the level holding measure names ("Revenue", "Cost") under a quarter level has no field of its own to
   * label it.
   */
  pseudo?: boolean;
  /** Width strategy for the facet track. Only used for row facet defs - column facets inherit the width of the data track above them. */
  colSize?: ColAutoSizeConfig;
  /** Schema of the fields a grouped flat table groups by, one entry per depth. Lets a row header renderer know the field behind each group level. */
  groupSchema?: DataSchema[];
  /** Only used for column facet defs - the default formatter for data values in every column; the deepest level that defines one wins. */
  valueFormatter?: ValueFormatter;
}

/**
 * Rendering configuration a viewmodel is created or updated with (`params.options`). It describes various properties of what the grid draws.
 */
export interface GridDataViewModelOptions {
  /**
    * One `VTrackDef` per column of `data`, indexed by column position. Each column is called a track and receives a `VTrackDef`. If the entry is empty, the viewmodel creates a default one.
    */
  vTrackDefs?: VTrackDef[];
  /** Per-level configuration for the header rows (`col`) and header columns (`row`). Each array is indexed by facet level; a level without an entry gets the defaults. */
  // TODO a level holds one entry regardless of how many dimensions `concat` places on it. `concat("quarter", "channel")`
  //      produces a single level, so quarter and channel share the same FacetDef and cannot be configured separately.
  facetDefs?: {
    /** One entry per row facet level, outermost first. Configures the header columns to the left of the data. */
    row: Partial<FacetDef>[];
    /** One entry per column facet level, topmost first. Configures the header rows above the data. */
    col: Partial<FacetDef>[];
    /** Which axis owns the corner cells where row facet columns and column facet rows intersect. `"col"`: column facet headers span across the row facet columns and the row facet headers sit in the last header row. `"row"`: row facet headers span down across the column facet rows. */
    axis: "row" | "col";
  };
}

/**
 * A `VTrackDef` with defaults filled in, as returned by `viewModel.vTrackDefs`. `renderer` and `colSize` are always present; `valueFormatter` may still be absent.
 */
export interface ResolvedVTrackDef extends VTrackDef {
  renderer: CellRenderer<any>;
  colSize: ColAutoSizeConfig;
  valueFormatter?: ValueFormatter;
}

export interface CellToMeasure {
  cell: HTMLElement;
  sizeKey: number;
  region: "left" | "center" | "right";
}

/**
 * A fixture class that the grid instantiates once, when the grid is created. A class for `left` or `right` must
 * extend `PVerticalFixture`, and a class for `top` or `bottom` must extend `PHorizontalFixture`; otherwise the grid
 * throws.
 * @param config - The grid config passed by user, merged with defaults.
 * @param con - The grid's container element, which holds every cell.
 * @param placeCellInDom - Provided by the grid. The fixture must call it for each of its cells on every render, and
 *   use the result: draw into `cell` when `contentDirty` is `true`, and return `cell` from `getCellsToRender` at the
 *   index of the position it starts on. See {@link PlaceCellFn}.
 */
export type PFixtureCls = new (config: GridConfig, con: HTMLElement, placeCellInDom: PlaceCellFn) => PFixture;
/**
 * The fixture classes to place on each edge of the grid view, one list per edge. Pass the classes, not instances.
 * The order in each list is the order on screen: left to right for `left` and `right`, top to bottom for `top`
 * and `bottom`. So the first `left` fixture is on the outer edge, and the first `right` fixture is next to the data.
 * - `top`: rows between the column facets and the data cells.
 * - `bottom`: rows below the data cells.
 * - `left`: columns on the left edge.
 * - `right`: columns on the right edge.
 *
 * See [Grid fixtures](../../docs/reference/grid-fixtures.md).
 */
export interface LayoutFixtureClasses {
  top: PFixtureCls[];
  left: PFixtureCls[];
  bottom: PFixtureCls[];
  right: PFixtureCls[];
}

/**
 * The payload of one metadata entry: a plain object whose keys and values are defined by the consumer. The grid stores and returns it without interpreting it.
 */
export type MetadataValue = Record<string, unknown>;

/**
 * Metadata entry for one column header cell, addressed by facet `level` and column `index`. Collected in `ViewModelMetadata.columnFacets`.
 */
export interface ColumnFacetMetadata {
  level: number;
  index: number;
  meta: MetadataValue;
}

/**
 * Metadata entry for one row header cell, addressed by facet `level` and row `index`. Collected in `ViewModelMetadata.rowFacets`.
 */
export interface RowFacetMetadata {
  level: number;
  index: number;
  meta: MetadataValue;
}

/**
 * Metadata entry for one corner / axis label cell, addressed by `axis` and facet `level`. Collected in `ViewModelMetadata.headers`.
 */
export interface HeaderMetadata {
  axis: "row" | "column";
  level: number;
  meta: MetadataValue;
}

/**
 * Metadata entry shared by every data cell in column `colIndex`. Collected in `ViewModelMetadata.valueColumns`.
 */
export interface ValueColumnMetadata {
  colIndex: number;
  meta: MetadataValue;
}

/**
 * Metadata entry shared by every data cell in row `rowIndex`. Collected in `ViewModelMetadata.valueRows`.
 */
export interface ValueRowMetadata {
  rowIndex: number;
  meta: MetadataValue;
}

/**
 * Metadata entry for the single data cell at `colIndex`, `rowIndex`. Collected in `ViewModelMetadata.valueCells`.
 */
export interface ValueCellMetadata {
  colIndex: number;
  rowIndex: number;
  meta: MetadataValue;
}

/**
 * Metadata attached to a viewmodel. See [Metadata](../../docs/reference/viewmodel.md#metadata).
 *
 * Pass metadata by filling the arrays below; read it back with the `get*` methods, which return `undefined` when no entry exists.
 */
export interface ViewModelMetadata {
  /** Entries for column header cells, addressed by facet `level` and column `index`. */
  columnFacets?: ColumnFacetMetadata[];
  /** Entries for row header cells, addressed by facet `level` and row `index`. */
  rowFacets?: RowFacetMetadata[];
  /** Entries for corner / axis label cells, addressed by `axis` and facet `level`. */
  headers?: HeaderMetadata[];
  /** Entries shared by every cell in a data column, addressed by `colIndex`. */
  valueColumns?: ValueColumnMetadata[];
  /** Entries shared by every cell in a data row, addressed by `rowIndex`. */
  valueRows?: ValueRowMetadata[];
  /** Entries for single data cells, addressed by `colIndex` and `rowIndex`. */
  valueCells?: ValueCellMetadata[];

  /** Metadata for the data cell at `colIndex`, `rowIndex`. */
  getValueCellMeta(colIndex: number, rowIndex: number): MetadataValue | undefined;
  /** Metadata shared by the data column `colIndex`. */
  getValueColumnMeta(colIndex: number): MetadataValue | undefined;
  /** Metadata shared by the data row `rowIndex`. */
  getValueRowMeta(rowIndex: number): MetadataValue | undefined;
  /** Metadata for the column header cell at facet `level`, column `index`. */
  getColumnFacetMeta(level: number, index: number): MetadataValue | undefined;
  /** Metadata for the row header cell at facet `level`, row `index`. */
  getRowFacetMeta(level: number, index: number): MetadataValue | undefined;
  /** Metadata for the corner / axis label cell of `axis` at facet `level`. */
  getHeaderMeta(axis: "row" | "column", level: number): MetadataValue | undefined;
}

/**
 * Which data cell is being drawn and where to look up more about it.
 */
export interface ValueCellDataContext {
  /** The instance of viewmodel that's being used currently.*/
  viewModel: GridDataViewModel;
  /** Row index of the cell within the viewmodel's `data`. With pagination this is the index into the loaded block, not the source row. */
  rowIndex: number;
  /** Column index of the cell within the viewmodel's `data`. */
  colIndex: number;
  /** The value before `valueFormatter` was applied. Same as the value argument when no formatter is set. */
  rawValue: any;
}

export type FacetPredicate = (dim: string, dimVal: string | null, path: [string, string | null][]) => boolean;
export type CellPredicate = (value: any) => boolean;

export interface MatchingRuleProps {
  cellRenderer?: CellRenderer<any>;
  trackRenderer?: FacetCellRenderer;
  colSize?: ColAutoSizeConfig;
  valueFormatter?: ValueFormatter;
}

export interface FacetPredicateNode { type: "facet"; predicate: FacetPredicate; }
export interface CellPredicateNode { type: "cell"; predicate: CellPredicate; }
export type PredicateNode = FacetPredicateNode | CellPredicateNode;

export type TerminalOp =
  | { type: "prop"; props: MatchingRuleProps }
  | { type: "style"; fn: (container: HTMLElement) => void };

export interface MatchingRule {
  id: number;
  predicates: PredicateNode[];
  terminal: TerminalOp;
}
