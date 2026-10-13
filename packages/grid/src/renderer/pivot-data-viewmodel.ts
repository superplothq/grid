import { PivotSliceResult, FacetData, ViewModelMetadata } from "./types";
import { GridDataViewModel, ViewModelInitParams } from "./grid-data-viewmodel";

/**
 * Input for a `PivotDataViewModel`. The constructor takes it to create the viewmodel and `updateData` takes it to update one in place. Carries the 2D pivot data, the facets of both axes, and the grid configuration from `ViewModelInitParams`.
 */
export interface PivotDataViewModelParams extends ViewModelInitParams {
  /** 2D grid of values, column-major: `data[col][row]` is the value at column `col` and row `row`. One inner array per column of `columnFacets`, one entry per row of `rowFacets`. `null` means there is no value for that cell. */
  data: any[][];
  /**
   * Column header values, one array per header level, `columnFacets[level][colIndex]`. A value that covers several consecutive columns is repeated on each of them and the layout merges the run into one header cell, e.g. `[["Q1", "Q1", "Q2", "Q2"], ["revenue", "cost", "revenue", "cost"]]`.
   * @see [Facet merging](../../docs/reference/viewmodel.md#facet-merging)
   */
  columnFacets: FacetData;
  /**
   * Row header values, one array per level, `rowFacets[level][rowIndex]`. Entry `rowIndex` of every level describes row `rowIndex` of `data`. Same structure and merging as `columnFacets`, applied to the row axis; `null` at a level means the row has no value there, such as a subtotal row. Absent when there are no row headers.
   * @see [Facet merging](../../docs/reference/viewmodel.md#facet-merging)
   */
  rowFacets?: FacetData;
  /** Metadata for value cells, facets, and headers. Merged into the ViewModel on construction and `updateData`. */
  metadata?: Partial<ViewModelMetadata>;
}

/**
 * ViewModel for pivot grids. Adds multi-level row facets on top of the base viewmodel, so both axes can carry nested headers. Repeated facet values are merged into spanning header cells by the layout. Pagination is not supported: all rows are loaded at once.
 *
 * Example - quarters over measures on the column axis, regions on the row axis:
 * ```
 * columnFacets = [["Q1", "Q1", "Q2", "Q2"], ["revenue", "cost", "revenue", "cost"]]
 * rowFacets    = [["Europe", "Asia"]]
 * data = [
 *   [10, 30],   // Q1 revenue
 *   [ 4, 12],   // Q1 cost
 *   [20, 40],   // Q2 revenue
 *   [ 8, 16],   // Q2 cost
 * ]
 * ```
 *
 * Invariants:
 * - `this.data.length === this.vTrackDefs.length`
 * - `this.schema.length` is different - it holds the raw dimension/measure definitions from the dataset (e.g. 5 fields), while `data.length` is the pivoted column count wrt dimensional value after reshaping (e.g. 2 dimensions × 3 measure values = 6 columns).
 * @see [Facet merging](../../docs/reference/viewmodel.md#facet-merging)
 */
export class PivotDataViewModel extends GridDataViewModel {
  #rowFacets?: FacetData;

  constructor(params: PivotDataViewModelParams) {
    super(params.data, params.columnFacets);
    this.#rowFacets = params.rowFacets;
    this.schema = params.schema;
    this.init(params.options);
    if (params.metadata) this.mergeMetadata(params.metadata);
  }

  /** Number of row facet levels. For `hierarchy("region", "country")` on the row axis, returns 2. Returns 0 when there are no row dimensions. */
  get numRowFacetLevels() {
    return this.#rowFacets?.length ?? 0;
  }

  /** All row facet levels. `rowFacets[level][rowIndex]` is the facet value. Returns `[]` when there are no row dimensions. */
  get rowFacets(): FacetData {
    return this.#rowFacets || [];
  }

  /**
   * Updates the viewmodel with new data. Swaps internal data arrays, row facets, and re-initializes rendering options without constructing a new instance. `metaState` is preserved. It is lightweight, since the arrays are taken by reference and no rows are copied, so it can be called in the draw path.
   * @param params - New `PivotDataViewModelParams`.
   */
  updateData(params: PivotDataViewModelParams): void {
    this.updateBase(params.data, params.columnFacets);
    this.#rowFacets = params.rowFacets;
    if (params.schema !== undefined) this.schema = params.schema;
    this.init(params.options);
    if (params.metadata) this.mergeMetadata(params.metadata);
  }

  /** Clears the row facets, the row state this class adds on top of the base viewmodel. Must not be called directly: `reset()` calls it as part of resetting the whole viewmodel. */
  protected applyReset(): void {
    this.#rowFacets = undefined;
  }

  /**
   * Returns a [`PivotSliceResult`](/docs/api-references/type-references#pivotsliceresult) for the given range. Extends the base slice with row facets transposed to `rowFacets[rowIndex][level]`.
   *
   * Not meant to be used as a public API. It is kept public only so that tests can call it. Use `getViewportData` instead, with `{ peek: true }` to read a range without changing the viewport.
   * @param x0 - Start column index (inclusive).
   * @param y0 - Start row index (inclusive).
   * @param x1 - End column index (exclusive).
   * @param y1 - End row index (exclusive).
   * @returns Slice data with `rowFacets` grouped per row.
   */
  getSlice(x0: number, y0: number, x1: number, y1: number): PivotSliceResult {
    const result = { ...this.sliceBase(x0, y0, x1, y1), rowFacets: [] as (string | null)[][] };
    if (x0 === x1 && y0 === y1) {
      return result;
    }
    if (!this.numRowFacetLevels) {
      result.rowFacets = [];
      return result;
    }
    const rowFacets: (string | null)[][] = [];
    for (let y = y0; y < y1; y++) {
      const facets: (string | null)[] = [];
      for (let level = 0; level < this.#rowFacets!.length; level++) {
        facets.push(this.#rowFacets![level][y]);
      }
      rowFacets.push(facets);
    }
    result.rowFacets = rowFacets;
    return result;
  }
}
