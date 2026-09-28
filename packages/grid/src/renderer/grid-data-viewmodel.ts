import { DataSchema } from "../datamodel/types";
import { defaultFacetHeaderRenderer, defaultFacetRenderer, textRenderer } from "./cell-renderers";
import {
  BaseSliceResult,
  ColAutoSizeConfig,
  DataViewport,
  FacetData,
  FacetDef,
  GridDataViewModelOptions,
  IColAutoSizeStrategyStatic,
  MetadataValue,
  ResolvedVTrackDef,
  ValueFormatter,
  ViewModelMetadata } from "./types";

const defaultColAutoSize: ColAutoSizeConfig = { strategy: "max-cell" };
const defaultStaticColSize: IColAutoSizeStrategyStatic = { strategy: "static", width: 1, unit: "fr" };
const VIEWPORT_CALLBACK_DEBOUNCE_MS = 50;
const EMPTY_VIEWPORT: DataViewport = { x0: 0, y0: 0, x1: 0, y1: 0 };

interface ResolvedOptions {
  vTrackDefs: ResolvedVTrackDef[];
  facetDefs: { row: FacetDef[]; col: FacetDef[]; axis: "row" | "col" };
  hasStaticStrategy: boolean;
}

/**
 * Events a consumer can subscribe to with `register`, keyed by event name.
 * `viewportDataChange` fires, debounced, when the range requested through `getViewportData` differs from the previous one,
 * with the new `DataViewport`.
 * Use it for work that should follow the visible range, such as fetching the rows or children that just scrolled into view.
 */
export interface ViewModelCallbacks {
  viewportDataChange: (viewport: DataViewport) => void;
}

/**
 * The part of a viewmodel's params that describes the grid rather than the data. Subclass params interfaces extend this, and `createBlank` accepts it so a viewmodel can be configured once, before any data exists.
 */
export interface ViewModelInitParams {
  /** Rendering configuration for columns and facet levels. Resolved into `vTrackDefs` and `facetDefs`, and remembered - an `updateData` that omits it keeps the last one. */
  options?: GridDataViewModelOptions;
  /** [`DataSchema`](/docs/api-references/type-references#dataschema) definitions for the columns in `data`. */
  schema?: DataSchema[];
}

/**
 * Namespaced key-value store attached to the viewmodel. Persists across data updates and any lifecycle changes in the grid -
 * use it as a general-purpose grid store. The namespace is typically the calling component's name, preventing key collisions
 * when multiple components store state in the same metaState instance.
 *
 * @example
 * ```ts
 * viewModel.metaState.set("sort", "field", "revenue");
 * viewModel.metaState.get("sort")?.field;   // "revenue", still there after updateData
 * ```
 */
export class MetaState {
  #store: Map<string, Record<string, any>> = new Map();

  /** Sets a value under `namespace` and `key`. */
  set(namespace: string, key: string, value: any): void {
    let ns = this.#store.get(namespace);
    if (!ns) {
      ns = {};
      this.#store.set(namespace, ns);
    }
    ns[key] = value;
  }

  /** Returns all key-value pairs under `namespace`, or `undefined` if the namespace does not exist. */
  get(namespace: string): Record<string, any> | undefined {
    return this.#store.get(namespace);
  }

  /** Clears a single `key` within `namespace`, or the entire namespace if `key` is omitted. */
  clear(namespace: string, key?: string): void {
    if (key === undefined) {
      this.#store.delete(namespace);
    } else {
      const ns = this.#store.get(namespace);
      if (ns) {
        delete ns[key];
      }
    }
  }
}

// TODO pagination offsettop etc supported only for flat table not for pivot,
/**
 * Bridge between the datamodel and the renderer. Stores column-major data arrays (`data[col][row]`), column facets, and rendering configuration (VTrackDefs, FacetDefs). The renderer calls `getViewportData()` each render cycle to get a slice of the visible data based on the viewport.
 *
 * This is an abstract class that holds the functionality common to every viewmodel. It handles
 * - column axis (the data arrays, column facets and their sizing and rendering configuration)
 * - pagination state
 * - metadata and the `metaState` store
 * - base data slicing
 * - event registration and firing with debounce
 *
 * ### Dimensions
 *
 * `numRows` / `numCols` are the dimensions of the loaded `data[][]` arrays. Example - 3 rows loaded for the columns `name` and `age`:
 * ```
 * data    = [["Alice", "Bob", "Carol"], [30, 25, 28]]
 * numCols = 2   // data.length
 * numRows = 3   // data[0].length
 * ```
 *
 * ### Pagination
 *
 * `totalRows` is the total number of rows in the source, not just the ones loaded in memory via the viewmodel. With pagination, data is fetched in pages (e.g. 100 rows at a time). `numRows` reflects how many rows are currently loaded, while `totalRows` reflects the full dataset size reported by the server/datamodel.
 * - The renderer uses `totalRows` to compute the scroll height (`totalRows × rowHeight`) so the scrollbar represents the entire dataset.
 * - Viewmodels might check if there are more rows to be fetched and emit appropriate events.
 *
 * `offsetTop` is the number of source rows before the currently loaded block. With pagination, the loaded block may not start at row 0 (e.g. the user scrolled to page 3).
 * - The renderer uses `offsetTop × rowHeight` as top padding so the loaded rows are positioned correctly within the full scroll space.
 * - The viewmodel only holds one contiguous block of rows around the current viewport. The datamodel might keep every fetched page in memory (page 1, page 3 and page 4 loaded; page 2 not loaded), but the viewmodel only contains the pages that are contiguous (page 1 when the viewport is inside page 1; pages 3 and 4 when the viewport is inside those two pages). `offsetTop` is the source row index of the first loaded row.
 *
 * Example - a 1000-row source, 100 rows per page, viewport inside pages 3 and 4:
 * ```
 * columnFacets = [["name", "age"]]   // one header level, one label per column
 * data         = [[...200 names], [...200 ages]]
 * numCols      = 2
 * numRows      = 200    // pages 3 and 4 are loaded
 * offsetTop    = 200    // pages 1 and 2 (source rows 0-199) precede the loaded block
 * totalRows    = 1000   // source size, drives the scrollbar
 * ```
 * `data[col][0]` is source row 200 and `data[col][199]` is source row 399. In general, source row `r` is at `data[col][r - offsetTop]` when `offsetTop <= r < offsetTop + numRows`.
 *
 * Pagination is only supported by `FlattenedDataViewModel`. Pivot tables fetch all data at once, so for `PivotDataViewModel` `totalRows = numRows` and `offsetTop = 0` always.
 *
 * ### Metadata
 *
 * Metadata is data about the data: values such as a column's min/max for heat bars, a per-cell quality flag, or a row's share of its group total. It is up to the consumer to map metadata onto grid coordinates and to decide what to use it for; a cell renderer, for example, can read it to draw rich cells. Each `meta` value is a plain object whose keys are owned by your code.
 *
 * Metadata can target six kinds of cells:
 * - Column-wide: one `meta` shared by every data cell in a column. Read with `getValueColumnMeta(colIndex)`. Example: `{ min, max }` so every cell in the column can scale a bar against the same range.
 * - Row-wide: one `meta` shared by every data cell in a row. Read with `getValueRowMeta(rowIndex)`. Example: `{ isTotal: true }` to style a subtotal row.
 * - Per cell: a `meta` for a single data cell. Read with `getValueCellMeta(colIndex, rowIndex)`. Example: `{ quality: "missing" }`.
 * - Column facet: a `meta` for a column header cell. Read with `getColumnFacetMeta(level, index)`. Example: a projection state for the "Q1" header.
 * - Row facet: a `meta` for a row header cell. Read with `getRowFacetMeta(level, index)`. Example: `{ profitPct: 42 }` for the "Germany" header.
 * - Header: a `meta` for a corner / axis label cell. Read with `getHeaderMeta(axis, level)`. Example: a sort indicator for the "Region" header.
 *
 * Coordinates use the viewmodel's own indexes, so with pagination a row-wide or per-cell entry refers to `data[col][rowIndex]`, not to the source row. Metadata is supplied through the `metadata` field of the viewmodel params; see `ViewModelMetadata` for the structure.
 *
 * ```ts
 * // supply column-wide metadata when creating (or updating) the viewmodel
 * const viewModel = new FlattenedDataViewModel({
 *   data,
 *   columnFacets,
 *   metadata: {
 *     valueColumns: [{ colIndex: 1, meta: { min: 0, max: 100 } }],
 *   },
 * });
 *
 * // a heat bar renderer for column 1 scales each value against that range
 * const range = ctx.viewModel.metadata.getValueColumnMeta(ctx.colIndex);
 * const width = range ? (value - range.min) / (range.max - range.min) : 0;
 * ```
 */
export abstract class GridDataViewModel {
  #numRows!: number;
  #numCols!: number;
  #colFacets!: FacetData;
  protected data!: any[][];
  #totalRows: number | undefined;
  #offsetTop: number | undefined;
  // null means nothing has been rendered yet, or new data invalidated the last render. Any real
  // viewport is a valid value including all zeros, so the null is what separates the two.
  #viewport: DataViewport | null = null;
  #callbacks: { [K in keyof ViewModelCallbacks]: Set<ViewModelCallbacks[K]> } = {
    viewportDataChange: new Set(),
  };
  #viewportCallbackTimer: ReturnType<typeof setTimeout> | null = null;
  #rawOptions: GridDataViewModelOptions | undefined;
  #resolvedOptions!: ResolvedOptions;
  #dataLoaded = true;
  schema?: DataSchema[];
  readonly metaState: MetaState = new MetaState();
  metadata: ViewModelMetadata;

  #valueCellIndex: Map<string, MetadataValue> = new Map();
  #valueColumnIndex: Map<number, MetadataValue> = new Map();
  #valueRowIndex: Map<number, MetadataValue> = new Map();
  #columnFacetIndex: Map<string, MetadataValue> = new Map();
  #rowFacetIndex: Map<string, MetadataValue> = new Map();
  #headerIndex: Map<string, MetadataValue> = new Map();

  /**
   * By default the constructor expects data. If the data is still in transit and the layer above manages that, create a blank viewmodel with the static `createBlank` instead and fill it later through `updateData`.
   * @param data - Column-major data arrays. `data[col][row]`.
   * @param columnFacets - Column header values. `columnFacets[level][colIndex]`.
   */
  constructor(data: any[][], columnFacets: FacetData) {
    this.updateBase(data, columnFacets);
    this.metadata = {
      getValueCellMeta: (col, row) => this.#valueCellIndex.get(`${col}:${row}`),
      getValueColumnMeta: (col) => this.#valueColumnIndex.get(col),
      getValueRowMeta: (row) => this.#valueRowIndex.get(row),
      getColumnFacetMeta: (level, index) => this.#columnFacetIndex.get(`${level}:${index}`),
      getRowFacetMeta: (level, index) => this.#rowFacetIndex.get(`${level}:${index}`),
      getHeaderMeta: (axis, level) => this.#headerIndex.get(`${axis}:${level}`),
    };
  }

  /**
   * Inserts or updates (with shallow merge) metadata on the viewmodel.
   * ```ts
   * this.mergeMetadata({ valueColumns: [{ colIndex: 1, meta: { min: 0, max: 100 } }] });
   * this.metadata.getValueColumnMeta(1); // { min: 0, max: 100 }
   * ```
   * @param incoming - Metadata to insert or update.
   */
  protected mergeMetadata(incoming: Partial<ViewModelMetadata>): void {
    this.metadata = { ...this.metadata, ...incoming };
    this.#rebuildMetadataIndexes();
  }

  #rebuildMetadataIndexes(): void {
    this.#valueCellIndex.clear();
    for (const entry of this.metadata.valueCells ?? []) {
      this.#valueCellIndex.set(`${entry.colIndex}:${entry.rowIndex}`, entry.meta);
    }
    this.#valueColumnIndex.clear();
    for (const entry of this.metadata.valueColumns ?? []) {
      this.#valueColumnIndex.set(entry.colIndex, entry.meta);
    }
    this.#valueRowIndex.clear();
    for (const entry of this.metadata.valueRows ?? []) {
      this.#valueRowIndex.set(entry.rowIndex, entry.meta);
    }
    this.#columnFacetIndex.clear();
    for (const entry of this.metadata.columnFacets ?? []) {
      this.#columnFacetIndex.set(`${entry.level}:${entry.index}`, entry.meta);
    }
    this.#rowFacetIndex.clear();
    for (const entry of this.metadata.rowFacets ?? []) {
      this.#rowFacetIndex.set(`${entry.level}:${entry.index}`, entry.meta);
    }
    this.#headerIndex.clear();
    for (const entry of this.metadata.headers ?? []) {
      this.#headerIndex.set(`${entry.axis}:${entry.level}`, entry.meta);
    }
  }

  /**
   * Replaces the internal data arrays and column facets. Subclasses can call this to update the base data.
   * @param data - Column-major data arrays. `data[col][row]`.
   * @param columnFacets - Column header values. `columnFacets[level][colIndex]`.
   */
  protected updateBase(data: any[][], columnFacets: FacetData): void {
    this.#viewport = null;
    this.#numCols = data.length;
    this.#numRows = data[0]?.length ?? 0;
    this.#colFacets = columnFacets;
    this.data = data;
    this.#dataLoaded = true;
  }

  /**
   * Creates a blank viewmodel with no data, no columns, and no facets. The only state where `isDataLoaded()` returns `false`.
   * Fill it later via `updateData`.
   * Use this function to create a viewmodel to set up the viewmodel while the data is in flight.
   * @param params - Grid configuration to apply up front. `options` survives the first `updateData` even when that call omits it.
   */
  static createBlank<T extends GridDataViewModel>(
    this: new (params: ViewModelInitParams & { data: any[][]; columnFacets: FacetData }) => T,
    params?: ViewModelInitParams,
  ): T {
    const viewModel = new this({ ...params, data: [], columnFacets: [] });
    viewModel.#dataLoaded = false;
    return viewModel;
  }

  /**
   * Returns the viewmodel to its blank state - drops data, facets, pagination, metadata, and the pending viewport callback,
   * then re-resolves rendering options against the now-empty structure.
   * Configuration survives: the remembered `options`, `schema`, `metaState` and registered callbacks are all preserved,
   * so the next `updateData` renders the same way even when it carries data only.
   */
  reset(): void {
    this.applyReset();
    this.#numCols = 0;
    this.#numRows = 0;
    this.#colFacets = [];
    this.data = [];
    this.#totalRows = undefined;
    this.#offsetTop = undefined;
    this.#viewport = null;
    if (this.#viewportCallbackTimer !== null) {
      clearTimeout(this.#viewportCallbackTimer);
      this.#viewportCallbackTimer = null;
    }
    this.mergeMetadata({
      valueCells: undefined,
      valueColumns: undefined,
      valueRows: undefined,
      columnFacets: undefined,
      rowFacets: undefined,
      headers: undefined,
    });
    this.init(undefined);
    this.#dataLoaded = false;
  }

  /** Called by `reset()` to perform subclass related resetting. */
  protected abstract applyReset(): void;

  /**
    * `true` when the loaded data has no rows. Here data loading is completed but there is no rows in the data.
    * This is different than `isDataLoaded` where the data loading to viewmodel is not done yet.
    * For a blank ViewModel, this returns true because it’s empty by definition.
    */
  isEmpty(): boolean {
    return this.#numRows === 0;
  }

  /** 
    * Detcts a blank viewmodel where data is not loaded yet.
    * `false` only for a viewmodel produced by `createBlank()` or `reset()` that has not been filled since.
    */
  isDataLoaded(): boolean {
    return this.#dataLoaded;
  }

  /**
   * Updates pagination state. See the `GridDataViewModel` class documentation for what these parameters hold.
   * @param totalRows - Total rows in the full dataset, or `undefined` to default to `numRows`.
   * @param offsetTop - Number of rows before the loaded contiguous block, or `undefined` to default to `0`.
   */
  protected updatePagination(totalRows: number | undefined, offsetTop: number | undefined): void {
    this.#totalRows = totalRows;
    this.#offsetTop = offsetTop;
  }

  /**
   * Init the viewmodel with `GridDataViewModelOptions`.
   *
   * The options you pass replace the previously remembered options in full; there is no per-key merge with the previous options. Missing fields are filled from the defaults, not from the previous options. Passing `undefined` reuses the remembered options.
   *
   * Options are not likely to change across data updates, so `init` normally receives the options once, at construction, and every later data update reuses them (`options` is `undefined`). You can still override them during a data update by passing new options.
   *
   * Defaults applied, as seen on the viewmodel afterwards:
   *
   * `viewModel.vTrackDefs[col]` - one entry per column of `data`:
   * - `renderer`: `textRenderer`
   * - `colSize`: `{ strategy: "max-cell" }`
   * - `valueFormatter`: the `valueFormatter` of the deepest column facet level that defines one, otherwise absent
   *
   * `viewModel.facetDefs.col[level]` and `viewModel.facetDefs.row[level]` - one entry per facet level:
   * - `text`: `""`
   * - `headerRenderer`: `defaultFacetHeaderRenderer`
   * - `trackRenderer`: `defaultFacetRenderer`
   * - `facetField`, `meta`, `pseudo`, `colSize`, `groupSchema`, `valueFormatter`: absent unless given
   * - entries beyond the number of facet levels are dropped
   *
   * `viewModel.facetDefs.axis`: `"col"`
   *
   * Static sizing is all or nothing. If any column or row facet has `colSize.strategy === "static"`, every other column and row facet is set to `{ strategy: "static", width: 1, unit: "fr" }` and `viewModel.hasStaticStrategy` is `true`.
   * @param options - Rendering options, or `undefined` to reuse the remembered ones (defaults when none were ever passed).
   */
  protected init(options: GridDataViewModelOptions | undefined): void {
    this.#rawOptions = options ?? this.#rawOptions;
    this.#resolvedOptions = this.#resolveOptions(this.#rawOptions);
  }

  #resolveOptions(options: GridDataViewModelOptions | undefined): ResolvedOptions {
    const inputVTrackDefs = options?.vTrackDefs;
    const inputColFacetDefs = options?.facetDefs?.col;
    let facetValueFormatter: ValueFormatter | undefined;
    if (inputColFacetDefs) {
      for (let level = inputColFacetDefs.length - 1; level >= 0; level--) {
        if (inputColFacetDefs[level]?.valueFormatter) {
          facetValueFormatter = inputColFacetDefs[level].valueFormatter;
          break;
        }
      }
    }
    const vTrackDefs: ResolvedVTrackDef[] = [];
    for (let col = 0; col < this.#numCols; col++) {
      const def = inputVTrackDefs?.[col];
      if (def?.renderer) {
        vTrackDefs.push({
          renderer: def.renderer,
          cellHeight: def.cellHeight,
          sampleData: def.sampleData,
          colSize: def.colSize ?? defaultColAutoSize,
          valueFormatter: def.valueFormatter ?? facetValueFormatter,
        });
      } else {
        vTrackDefs.push({
          renderer: textRenderer,
          colSize: def?.colSize ?? defaultColAutoSize,
          valueFormatter: def?.valueFormatter ?? facetValueFormatter,
        });
      }
    }

    const inputFacetDefs = options?.facetDefs;

    const facetDefs = {
      row: this.#resolveFacetDefs(inputFacetDefs?.row, this.numRowFacetLevels),
      col: this.#resolveFacetDefs(inputFacetDefs?.col, this.#colFacets.length),
      axis: inputFacetDefs?.axis ?? "col",
    };

    const hasStaticStrategy = vTrackDefs.some(d => d.colSize.strategy === "static") ||
      facetDefs.row.some(d => d.colSize?.strategy === "static");
    if (hasStaticStrategy) {
      for (const d of [...vTrackDefs, ...facetDefs.row]) {
        if (d.colSize?.strategy !== "static") d.colSize = defaultStaticColSize;
      }
    }

    return { vTrackDefs, facetDefs, hasStaticStrategy };
  }

  #resolveFacetDefs(input: Partial<FacetDef>[] | undefined, count: number): FacetDef[] {
    const defs: FacetDef[] = [];
    for (let i = 0; i < count; i++) {
      const d = input?.[i];
      defs.push({
        text: d?.text ?? "",
        trackRenderer: d?.trackRenderer ?? defaultFacetRenderer,
        headerRenderer: d?.headerRenderer ?? defaultFacetHeaderRenderer,
        ...(d?.facetField !== undefined && { facetField: d.facetField }),
        ...(d?.meta !== undefined && { meta: d.meta }),
        ...(d?.pseudo !== undefined && { pseudo: d.pseudo }),
        ...(d?.colSize !== undefined && { colSize: d.colSize }),
        ...(d?.groupSchema !== undefined && { groupSchema: d.groupSchema }),
        ...(d?.valueFormatter !== undefined && { valueFormatter: d.valueFormatter }),
      });
    }
    return defs;
  }

  /** Resolved per-column rendering configuration. One entry per column in `data`. */
  get vTrackDefs(): ResolvedVTrackDef[] {
    return this.#resolvedOptions.vTrackDefs;
  }

  /** Resolved facet rendering configuration for row and column facet levels. */
  get facetDefs(): ResolvedOptions["facetDefs"] {
    return this.#resolvedOptions.facetDefs;
  }

  /** `true` if any column or facet uses `"static"` sizing strategy. When true, all columns/facets use static sizing. */
  get hasStaticStrategy(): boolean {
    return this.#resolvedOptions.hasStaticStrategy;
  }

  /**
   * Overrides the column sizing strategy for a single column.
   * @param colIndex - The column index to update.
   * @param colSize - The new [`ColAutoSizeConfig`](/docs/api-references/type-references#colautosizeconfig) to apply.
   */
  setColSize(colIndex: number, colSize: ResolvedVTrackDef["colSize"]): void {
    this.#resolvedOptions.vTrackDefs[colIndex].colSize = colSize;
  }

  /** Number of row facet levels. */
  abstract get numRowFacetLevels(): number;

  /** Number of column facet levels (header rows above data). */
  get numColFacetLevels() {
    return this.#colFacets.length;
  }

  /** Number of rows in the loaded `data[][]` arrays. */
  get numRows() {
    return this.#numRows;
  }

  /** Number of columns in the loaded `data[][]` arrays. */
  get numCols() {
    return this.#numCols;
  }

  /** Total rows in the full dataset. Used by the renderer for scrollbar sizing. Defaults to `numRows` when not set. */
  get totalRows(): number {
    return this.#totalRows ?? this.#numRows;
  }

  /** Number of rows before the contiguous data block loaded in the viewmodel. The viewmodel can only hold one contiguous block of rows; `offsetTop` tells the renderer where that block sits within the full dataset. Defaults to `0`. */
  get offsetTop(): number {
    return this.#offsetTop ?? 0;
  }

  /**
   * Returns the column facet value at the given level and column index.
   * @param level - The facet level (0 = topmost header row).
   * @param colIndex - The column index.
   * @returns The facet value, `null` if merged with the previous column, or `undefined` if out of bounds.
   */
  getColFacetValue(level: number, colIndex: number): string | null | undefined {
    return this.#colFacets[level][colIndex];
  }

  /** All column facet levels. `columnFacets[level][colIndex]` is the facet value.*/
  get columnFacets(): FacetData {
    return this.#colFacets;
  }

  /** All row facet levels. Subclasses implement this as this class does not handle row facets. */
  abstract get rowFacets(): FacetData;

  // TODO this can be optimized even more since this sits in the hot path of every render cycle
  //      we can operate using just pointers.
  /**
   * Slices the base data and column facets for the given viewport range. This class only handles the column axis. The row axis differs per subclass (multi-level `rowFacets` for pivot, a single-level `rowFacet` plus packed `rowMeta` for flat tables), so subclass `getSlice` implementations call this and extend the result with their row-specific data.
   * @param x0 - Start column index (inclusive).
   * @param y0 - Start row index (inclusive).
   * @param x1 - End column index (exclusive).
   * @param y1 - End row index (exclusive).
   * @returns A [`BaseSliceResult`](/docs/api-references/type-references#basesliceresult) with `data` in column-major format and `columnFacets` transposed to `[colIndex][level]`.
   */
  protected sliceBase(x0: number, y0: number, x1: number, y1: number): BaseSliceResult {
    if (x0 === x1 && y0 === y1) {
      return {
        numRows: this.#numRows,
        numCols: this.#numCols,
        sliceNumRows: 0,
        sliceNumCols: 0,
      };
    }

    const columnFacets: (string | null)[][] = [];
    for (let x = x0; x < x1; x++) {
      const facets: (string | null)[] = [];
      for (let level = 0; level < this.#colFacets.length; level++) {
        facets.push(this.#colFacets[level][x]);
      }
      columnFacets.push(facets);
    }

    const data: any[][] = [];
    for (let x = x0; x < x1; x++) {
      const column: any[] = [];
      for (let y = y0; y < y1; y++) {
        column.push(this.data[x][y]);
      }
      data.push(column);
    }

    return {
      // TODO[now] numRows and numCols are really necessary if those could be retrieved from class memebers.
      numRows: this.#numRows,
      numCols: this.#numCols,
      sliceNumRows: y1 - y0,
      sliceNumCols: x1 - x0,
      columnFacets,
      data,
    };
  }

  /**
   * Returns a slice of data for the given range. Subclasses must implement this and return the data relevant to their row axis. This method is called from `getViewportData`.
   * @param x0 - Start column index (inclusive).
   * @param y0 - Start row index (inclusive).
   * @param x1 - End column index (exclusive).
   * @param y1 - End row index (exclusive).
   * @returns A subclass-specific slice result ([`PivotSliceResult`](/docs/api-references/type-references#pivotsliceresult) or [`FlatSliceResult`](/docs/api-references/type-references#flatsliceresult)).
   */
  abstract getSlice(x0: number, y0: number, x1: number, y1: number): BaseSliceResult;

  /**
   * Returns the data slice for the viewport identified by `x0`-`x1` (columns) and `y0`-`y1` (rows). This is the method consumers of the viewmodel should use; the renderer calls it each render cycle. Returns a [`BaseSliceResult`](/docs/api-references/type-references#basesliceresult) for the visible range and fires a debounced `viewportDataChange` callback when the viewport changes.
   * @param x0 - Start column index (inclusive).
   * @param y0 - Start row index (inclusive).
   * @param x1 - End column index (exclusive).
   * @param y1 - End row index (exclusive).
   * @returns The slice result from `getSlice`.
   */
  getViewportData(x0: number, y0: number, x1: number, y1: number): BaseSliceResult {
    const prev = this.#viewport;
    this.#viewport = { x0, y0, x1, y1 };
    const result = this.getSlice(x0, y0, x1, y1);

    if (prev && prev.x0 === x0 && prev.y0 === y0 && prev.x1 === x1 && prev.y1 === y1) {
      return result;
    }

    if (this.#viewportCallbackTimer !== null) clearTimeout(this.#viewportCallbackTimer);
    this.#viewportCallbackTimer = setTimeout(() => {
      this.#viewportCallbackTimer = null;
      const vp = this.#viewport!;
      for (const cb of this.#callbacks.viewportDataChange) cb(vp);
    }, VIEWPORT_CALLBACK_DEBOUNCE_MS);

    return result;
  }

  /** The most recent viewport bounds passed to `getViewportData`. All zeros before the first render, and after an `updateData` until the next one. */
  get viewport(): DataViewport {
    return this.#viewport ?? EMPTY_VIEWPORT;
  }

  /**
   * Registers a callback for viewmodel events (e.g. `"viewportDataChange"`).
   * @param name - The event name.
   * @param callback - The callback function.
   * @returns An unsubscribe function that removes the callback.
   */
  register<K extends keyof ViewModelCallbacks>(name: K, callback: ViewModelCallbacks[K]): () => void {
    this.#callbacks[name].add(callback);
    return () => { this.#callbacks[name].delete(callback); };
  }
}
