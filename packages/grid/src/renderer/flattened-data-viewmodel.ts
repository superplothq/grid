import { FlatSliceResult, FacetData, FlatRowMeta, ViewModelMetadata } from "./types";
import { GridDataViewModel, ViewModelInitParams } from "./grid-data-viewmodel";

const DEPTH_SHIFT = 4;
const DEPTH_MASK  = 0xF0;
const LEAF_MASK   = 0x08;
const EXPAND_MASK = 0x04;

function getDepth(bits: number): number {
  return (bits & DEPTH_MASK) >> DEPTH_SHIFT;
}

/**
 * Packs depth, isLeaf, and isExpanded into a single byte. Bits 7-4: depth (0-15), bit 3: isLeaf, bit 2: isExpanded.
 * @param depth - Nesting depth (0 = root group level, max 15).
 * @param isLeaf - `true` for leaf/data rows that cannot be expanded further.
 * @param isExpanded - `true` if this group row is currently expanded.
 * @returns A single byte encoding all three fields.
 */
export function createRowMeta(depth: number, isLeaf: boolean, isExpanded: boolean): number {
  return ((depth << DEPTH_SHIFT) & DEPTH_MASK) | (isLeaf ? LEAF_MASK : 0) | (isExpanded ? EXPAND_MASK : 0);
}

/**
 * Input for a `FlattenedDataViewModel`. The constructor takes it to create the viewmodel and `updateData` takes it to update one in place. Carries the flattened row data of a standard, tree or grouped-row grid plus the grid configuration from `ViewModelInitParams`.
 */
export interface FlattenedDataViewModelParams extends ViewModelInitParams {
  /** Column-major data arrays for the visible rows. Each inner array holds all values for one column - e.g. 3 rows with columns `[name, age]` is `[["Alice", "Bob", "Carol"], [30, 25, 28]]`. This data is always contiguous (no gaps) - only pages that form a contiguous block around the current scroll position are included. Column-major layout supports large datasets efficiently as the renderer can access and iterate a single column array without touching other columns. */
  data: any[][];
  /**
   * Column header labels, one array per header level, `columnFacets[level][colIndex]`. A plain table has one level. Extra levels above it create grouped headers; a group label is repeated on every column it covers and the layout merges the run into one header cell.
   * @see [Facet merging](../../docs/reference/viewmodel.md#facet-merging)
   */
  columnFacets: FacetData;
  /** Group labels, one entry per row of `data`: `rowFacet[i]`, `rowMeta[i]` and `data[col][i]` all describe row `i`. Present when the rows are grouped, absent for a plain table. A group row carries its group label here (e.g. `"USA"`) and a data row carries `null`. `rowMeta` then holds, per row: `depth`, 0 for a top-level group row, one more per nesting level, and one deeper than its group for a data row; `isExpanded`, `true` on a group row whose children are currently shown; `isLeaf`, `true` on a row that cannot be expanded, which is every data row and any group row with nothing beneath it. */
  rowFacet?: (string | null)[];
  /** Packed row metadata byte array encoding depth, isLeaf, and isExpanded per row. `createRowMeta` is used to pack meta. */
  rowMeta?: Uint8Array;
  /** Total number of rows the data source has, including expanded children. This is larger than the rows in `data` since pages are lazy loaded - only a contiguous subset is present in `data`. The renderer uses this for scrollbar sizing and virtual scroll calculations. */
  totalRows?: number;
  /** Number of rows in the data source that precede the returned `data` block. Since pages are lazy loaded, the page cache can have holes - only a contiguous block around the current scroll position is included in `data`. `offsetTop` tells the renderer how many rows come before this block, so it can position the rendered rows correctly within the full virtual scroll area. */
  offsetTop?: number;
  /** Metadata for value cells, facets, and headers. Merged into the ViewModel on construction and `updateData`. */
  metadata?: Partial<ViewModelMetadata>;
}

/**
 * ViewModel for flat, grouped-row and tree grids. A plain table is `data` plus `columnFacets`. Grouping and trees add a single-level `rowFacet` holding the group labels and a packed per-row `rowMeta` (`Uint8Array`) holding depth, leaf and expanded state, so rows can nest and expand or collapse. Supports pagination via `totalRows` and `offsetTop`.
 *
 * This viewmodel supports only one row facet level. The key of a grouped table and of a tree table is drawn in that one facet. `depth` controls the nesting, and `FacetDef.groupSchema` describes the fields when several fields are used to create the nesting.
 *
 * Example - columns `country`, `city`, `revenue`, grouped by country; USA expanded with one row, Canada collapsed. Group rows carry the aggregate in measure columns and `null` in dimension columns:
 * ```
 * columnFacets = [["country", "city", "revenue"]]
 * rowFacet     = ["USA", null,  "Canada"]
 * rowMeta      = new Uint8Array([
 *   createRowMeta(0, false, true),    // USA group, expanded
 *   createRowMeta(1, true,  false),   // data row under USA
 *   createRowMeta(0, false, false),   // Canada group, collapsed
 * ])
 * data = [
 *   [null, "USA", null],   // country
 *   [null, "NYC", null],   // city
 *   [300,  300,   90  ],   // revenue
 * ]
 * ```
 *
 * Invariants:
 * - `this.data.length === this.vTrackDefs.length` (both equal `numCols`, built from `ir.project`). If this viewmodel is being generated from a datamodel, the projection (`ir.project`) determines which fields are present in the viewmodel.
 * - `this.schema.length === this.data.length` should be true. Note for upstream (datamodel layer): schema is fully generated from the datamodel; if a projection is present, schema needs to be updated to reflect it so that extra fields from the original datamodel are not present in the viewmodel.
 * - `columnFacets`: the last level holds the original column names/labels. Any nesting or grouping is done by building additional layers on top.
 */
export class FlattenedDataViewModel extends GridDataViewModel {
  #rowFacet?: (string | null)[];
  #rowMeta?: Uint8Array;

  /**
   * @param params - [`FlattenedDataViewModelParams`](/docs/api-references/type-references#flatteneddataviewmodelparams) containing flat row data, optional grouping metadata, and pagination state.
   */
  constructor(params: FlattenedDataViewModelParams) {
    super(params.data, params.columnFacets);
    this.#rowFacet = params.rowFacet;
    this.#rowMeta = params.rowMeta;
    this.schema = params.schema;
    this.init(params.options);
    this.updatePagination(params.totalRows, params.offsetTop);
    if (params.metadata) this.mergeMetadata(params.metadata);
  }

  /** Number of row facet levels, 0 or 1. With 0 there is no row facet, i.e. a basic table. With 1 there is a single row facet that holds the group labels of a grouped-row grid or the node labels of a tree view. There is never more than one: nesting is expressed by `depth` in `rowMeta`, not by extra facet levels. */
  get numRowFacetLevels(): number {
    return this.#rowFacet ? 1 : 0;
  }

  /**
   * Row facet wrapped in level-major format: `[rowFacet]` (single level). Returns `[]` when no `rowFacet` was provided.
   * ```
   * rowFacets = [["USA", null, "Canada"]]   // one level
   * ```
   */
  get rowFacets(): FacetData {
    return this.#rowFacet ? [this.#rowFacet] : [];
  }

  /**
   * Sets the expand bit in the metadata byte. Changes only the row's own state; the children are not added to `data`. Any real fetching needs to be done by glue code (and the datamodel if it is in use), which then passes the new rows through `updateData`.
   * @param rowIndex - The row index to expand.
   */
  expand(rowIndex: number): void {
    this.#rowMeta![rowIndex] = this.#rowMeta![rowIndex] | EXPAND_MASK;
  }

  /**
   * Clears the expand bit in the metadata byte. Changes only the row's own state; the children are not removed from `data`. Removing them needs to be done by glue code (and the datamodel if it is in use), which then passes the remaining rows through `updateData`.
   * @param rowIndex - The row index to collapse.
   */
  collapse(rowIndex: number): void {
    this.#rowMeta![rowIndex] = this.#rowMeta![rowIndex] & ~EXPAND_MASK;
  }

  /**
   * Flips the expand bit in the metadata byte. Changes only the row's own state; children are neither added to nor removed from `data`. Any real fetching or removing needs to be done by glue code (and the datamodel if it is in use), which then passes the resulting rows through `updateData`.
   * @param rowIndex - The row index to toggle.
   */
  toggleExpand(rowIndex: number): void {
    this.#rowMeta![rowIndex] = this.#rowMeta![rowIndex] ^ EXPAND_MASK;
  }

  /**
   * Updates the viewmodel with new data. Swaps internal data arrays, row facet, row metadata, and pagination state without constructing a new instance. `metaState` is preserved. It is lightweight, since the arrays are taken by reference and no rows are copied, so it can be called in the draw path.
   * @param params - New `FlattenedDataViewModelParams`.
   */
  updateData(params: FlattenedDataViewModelParams): void {
    this.updateBase(params.data, params.columnFacets);
    this.#rowFacet = params.rowFacet;
    this.#rowMeta = params.rowMeta;
    this.init(params.options);
    this.updatePagination(params.totalRows, params.offsetTop);
    if (params.metadata) this.mergeMetadata(params.metadata);
  }

  /** Clears the row facet and the row metadata, the row state this class adds on top of the base viewmodel. Must not be called directly: `reset()` calls it as part of resetting the whole viewmodel. */
  protected applyReset(): void {
    this.#rowFacet = undefined;
    this.#rowMeta = undefined;
  }

  /**
   * Given a row index, returns the hierarchy of the nesting for that row: the group labels from the outermost group down to the row itself. Used to identify a group by its path (e.g. for expand/collapse).
   *
   * Example - rows grouped by region, then country:
   * ```
   * row 0   Europe            depth 0
   * row 1     Germany         depth 1
   * row 2     France          depth 1
   * row 3   Asia              depth 0
   * row 4     Japan           depth 1
   *
   * getSelectPath(0)  ->  ["Europe"]
   * getSelectPath(2)  ->  ["Europe", "France"]
   * getSelectPath(4)  ->  ["Asia", "Japan"]
   * ```
   * @param rowIndex - The row index to build the path for.
   * @returns Array of group values from root to the target row, e.g. `["Europe", "Germany"]`.
   */
  getSelectPath(rowIndex: number): string[] {
    const meta = this.#rowMeta!;
    const facet = this.#rowFacet!;
    const targetDepth = getDepth(meta[rowIndex]);
    const path: string[] = new Array(targetDepth + 1);
    path[targetDepth] = facet[rowIndex] as string;
    let remaining = targetDepth;
    for (let i = rowIndex - 1; i >= 0 && remaining > 0; i--) {
      const d = getDepth(meta[i]);
      if (d < remaining) {
        path[d] = facet[i] as string;
        remaining = d;
      }
    }
    return path;
  }

  private unpackMeta(bits: number): FlatRowMeta {
    return {
      depth: getDepth(bits),
      isLeaf: (bits & LEAF_MASK) !== 0,
      isExpanded: (bits & EXPAND_MASK) !== 0,
    };
  }

  /**
   * Returns a [`FlatSliceResult`](/docs/api-references/type-references#flatsliceresult) for the given range. Extends the base slice with single-level `rowFacets` and unpacked `rowMeta` ([`FlatRowMeta`](/docs/api-references/type-references#flatrowmeta) objects) for the visible rows.
   *
   * Not meant to be used as a public API. It is kept public only so that tests can call it. Use `getViewportData` instead, with `{ peek: true }` to read a range without changing the viewport.
   * @param x0 - Start column index (inclusive).
   * @param y0 - Start row index (inclusive).
   * @param x1 - End column index (exclusive).
   * @param y1 - End row index (exclusive).
   * @returns Slice data with `rowFacets` and `rowMeta` for the visible rows.
   */
  getSlice(x0: number, y0: number, x1: number, y1: number): FlatSliceResult {
    const result = { ...this.sliceBase(x0, y0, x1, y1), rowFacets: [] as (string | null)[], rowMeta: [] as FlatRowMeta[] };
    if (x0 === x1 && y0 === y1) {
      return result;
    }
    if (!result.data) {
      return result;
    }
    if (this.#rowFacet) {
      for (let y = y0; y < y1; y++) {
        result.rowFacets.push(this.#rowFacet[y]);
      }
    }

    if (this.#rowMeta) {
      for (let y = y0; y < y1; y++) {
        result.rowMeta.push(this.unpackMeta(this.#rowMeta[y]));
      }
    }

    return result;
  }
}
