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
 */
export interface ViewModelCallbacks {
  /**
   * Fires with the new `DataViewport` after a `getViewportData` call whose range differs from the previous one.
   * Debounced by 50ms, so a fast scroll fires once at the end instead of once per frame. A call with
   * `{ peek: true }` never fires it. The first `getViewportData` after `updateData` always fires it, since new
   * data may sit behind the same range.
   *
   * Use it for work that should follow the visible range on rows that are already loaded, such as expanding or
   * decorating the rows that just scrolled into view, or fetching extra detail for them. It does not report rows
   * that are missing; the grid's `viewDataEmpty` event does that.
   */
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
 * Key-value store on the viewmodel for view state that must outlive a draw, such as a column selection read by a
 * custom renderer. Values are grouped by namespace so different features don't collide. It survives every draw,
 * `updateData` and `reset`, and every grid showing the viewmodel reads the same state. It has no reactivity:
 * setting a value does not redraw the grid.
 *
 * @example
 * ```ts
 * viewModel.metaState.set("columnSelection", "cols", [0, 2]);
 * viewModel.metaState.get("columnSelection")?.cols;   // [0, 2], still there after updateData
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
 * Holds a contiguous block of render-ready data and view config. Stores column-major data arrays (`data[col][row]`), column facets, and rendering configuration (VTrackDefs, FacetDefs). The renderer calls `getViewportData()` each render cycle to get a slice of the visible data based on the viewport.
 *
 * This is an abstract class that holds the functionality common to every viewmodel. It handles
 * - column axis (the data arrays, column facets and their sizing and rendering configuration)
 * - pagination state
 * - metadata and the `metaState` store
 * - base data slicing
 * - event registration and firing with debounce
 *
 * `numRows` / `numCols` are the dimensions of the loaded `data[][]` arrays (the data the viewmodel holds; the source may hold a lot more). `totalRows` and `offsetTop` place the loaded rows inside the full source when a flat table is paginated; for a pivot `totalRows = numRows` and `offsetTop = 0` always.
 * @see [Data layout](../../docs/reference/viewmodel.md#data-layout)
 * @see [Pagination](../../docs/reference/viewmodel.md#pagination)
 * @see [Metadata](../../docs/reference/viewmodel.md#metadata)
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
  /**
   * Definitions of the source fields behind the data, as opposed to the cells themselves. The grid does not read it.
   *
   * - In a flat table, the data columns are taken from these fields, but the list can hold fields that are not shown, and its order need not match the columns.
   * - In a pivot, it holds the dimension and measure fields from before pivoting. A data column combines dimension values with a measure, so no single field matches a data column.
   *
   * Glue code sets it through the `schema` params, usually with the same fields it gave the datamodel. The built-in datamodels do not include it in the params they return.
   *
   * Look a field up by its name, not by its position, for example by matching a column facet label or a `groupSchema` entry. Use it to decide per-field behavior, such as which kind of filter to offer for a column.
   *
   * ```ts
   * // Flat table: three source fields, two of them shown as columns
   * schema       = [{ name: "region", type: "dimension" }, { name: "revenue", type: "measure" }, { name: "units", type: "measure" }]
   * columnFacets = [["units", "region"]]
   * data         = [[120, 105], ["Europe", "Asia"]]
   *
   * // the field behind column 0, found by its facet label
   * const field = viewModel.schema!.find((f) => f.name === viewModel.columnFacets[0][0]);   // units, a measure
   *
   * // Pivot: region on rows, quarter on columns, revenue as the values
   * schema       = [{ name: "region", type: "dimension" }, { name: "quarter", type: "dimension" }, { name: "revenue", type: "measure" }]
   * rowFacets    = [["Europe", "Asia"]]
   * columnFacets = [["Q1", "Q2", "Q3", "Q4"]]
   * data         = [[10, 30], [20, 40], [15, 35], [25, 45]]
   *
   * // 3 fields, 4 data columns: every column is quarter = Qn combined with revenue, so no field matches a column by position
   * ```
   */
  schema?: DataSchema[];
  /** MetaState container for this viewmodel instance. See [`MetaState`](/docs/api-references/type-references#metastate). */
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
   *
   * Not meant to be used as a public API. It is kept public only so that tests can call it. Use `getViewportData` instead, with `{ peek: true }` to read a range without changing the viewport.
   * @param x0 - Start column index (inclusive).
   * @param y0 - Start row index (inclusive).
   * @param x1 - End column index (exclusive).
   * @param y1 - End row index (exclusive).
   * @returns A subclass-specific slice result ([`PivotSliceResult`](/docs/api-references/type-references#pivotsliceresult) or [`FlatSliceResult`](/docs/api-references/type-references#flatsliceresult)).
   */
  abstract getSlice(x0: number, y0: number, x1: number, y1: number): BaseSliceResult;

  /**
   * Returns the data slice for columns `x0` to `x1 - 1` and rows `y0` to `y1 - 1`, as a [`BaseSliceResult`](/docs/api-references/type-references#basesliceresult). The renderer calls it on every render cycle with the visible range, and a debounced `viewportDataChange` fires when the range changes. Glue code does not need to call it. A renderer that reads cells other than its own passes `{ peek: true }`.
   *
   * The result is cut to the requested range and indexed relative to it, so `data[0][0]` is the cell at `x0`, `y0`. Two things differ from how the viewmodel stores them:
   * - Facets are transposed. The viewmodel stores `columnFacets[level][colIndex]`; the result has `columnFacets[colIndex][level]`, one array per column holding its value at every level. Row facets come back the same way for a pivot, `rowFacets[rowIndex][level]`. For a flat table `rowFacets` is a plain list with one label per row, and `rowMeta` is unpacked from bytes into `{ depth, isLeaf, isExpanded }` objects. Without row facets `rowFacets` is an empty array, and so is `rowMeta` for a flat table without row metadata.
   * - `numRows` / `numCols` are the totals of the viewmodel, while `sliceNumRows` / `sliceNumCols` are the size of the result.
   *
   * Example - a viewmodel with two header levels, four columns and three rows:
   * ```
   * columnFacets = [["Q1", "Q1", "Q2", "Q2"], ["revenue", "cost", "revenue", "cost"]]   // [level][colIndex]
   * data         = [[10, 20, 30], [1, 2, 3], [40, 50, 60], [4, 5, 6]]                    // [colIndex][rowIndex]
   *
   * getViewportData(1, 0, 3, 2)   // columns 1-2, rows 0-1
   * // {
   * //   numRows: 3, numCols: 4,
   * //   sliceNumRows: 2, sliceNumCols: 2,
   * //   columnFacets: [["Q1", "cost"], ["Q2", "revenue"]],   // [colIndex][level]
   * //   data: [[1, 2], [40, 50]],
   * //   rowFacets: ...                                       // per subclass, see above
   * // }
   * ```
   * When both dimensions are empty (`x0 === x1` and `y0 === y1`), `data` and `columnFacets` are absent.
   * @param x0 - Start column index (inclusive).
   * @param y0 - Start row index (inclusive).
   * @param x1 - End column index (exclusive).
   * @param y1 - End row index (exclusive).
   * @param options - Pass `{ peek: true }` to read the range without recording it as the viewport and without firing `viewportDataChange`. Use it for any read that is not the drawing of the visible range.
   * @returns A `BaseSliceResult`; a `PivotSliceResult` from a pivot viewmodel and a `FlatSliceResult` from a flat one.
   */
  getViewportData(x0: number, y0: number, x1: number, y1: number, options?: { peek?: boolean }): BaseSliceResult {
    if (options?.peek) return this.getSlice(x0, y0, x1, y1);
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
   *
   * Example:
   * ```ts
   * const unsubscribe = viewModel.register("viewportDataChange", ({ x0, y0, x1, y1 }) => {
   *   // columns x0 to x1 - 1 and rows y0 to y1 - 1 are now in view
   * });
   *
   * unsubscribe();
   * ```
   * @param name - The event name.
   * @param callback - The callback function.
   * @returns An unsubscribe function that removes the callback.
   */
  register<K extends keyof ViewModelCallbacks>(name: K, callback: ViewModelCallbacks[K]): () => void {
    this.#callbacks[name].add(callback);
    return () => { this.#callbacks[name].delete(callback); };
  }
}
