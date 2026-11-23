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
 * Packs depth, isLeaf, and isExpanded into a single byte.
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
  /** Column-major data arrays for the visible rows. Each inner array holds all values for one column - e.g. 3 rows with columns `[name, age]` is `[["Alice", "Bob", "Carol"], [30, 25, 28]]`. This data is always one contiguous block of rows (no gaps), usually the block around the viewport that is currently requested. Column-major layout supports large datasets efficiently, as a consumer (such as the renderer) can access and iterate a single column array without touching other columns. */
  data: any[][];
  /**
   * Column header labels, one array per header level, `columnFacets[level][colIndex]`. A plain table has one level. Extra levels above it create grouped headers; a group label is repeated on every column it covers and the layout merges the run into one header cell.
   * @see [Facet merging](../../docs/reference/viewmodel.md#facet-merging)
   */
  columnFacets: FacetData;
  /**
   * Row labels, one entry per row of `data`, shown in the row facet column: `rowFacet[i]`, `rowMeta[i]` and
   * `data[col][i]` all describe row `i`. Required for grouped-row and tree grids; optional for a plain table.
   * `null` means the row has no label.
   */
  rowFacet?: (string | null)[];
  /**
   * Per-row state, one entry per row of `data`, built with `createRowMeta`:
   * - `depth`: 0 for a top-level row, one more per nesting level.
   * - `isExpanded`: `true` on a row whose children are currently shown.
   * - `isLeaf`: `true` on a row that cannot be expanded, because it has nothing beneath it.
   *
   * Example - rows grouped by region, then country; Europe expanded, Asia collapsed:
   * ```
   * rowFacet = ["Europe", "Germany", "France", "Asia"]
   * rowMeta  = new Uint8Array([
   *   createRowMeta(0, false, true),    // Europe: top level, expanded
   *   createRowMeta(1, true,  false),   // Germany: under Europe, nothing beneath it
   *   createRowMeta(1, true,  false),   // France: under Europe, nothing beneath it
   *   createRowMeta(0, false, false),   // Asia: top level, collapsed
   * ])
   * ```
   */
  rowMeta?: Uint8Array;
  /** Total number of rows the data source has, including expanded children. This is larger than the rows in `data` since pages are lazy loaded - only a contiguous subset is present in `data`. The renderer uses this for scrollbar sizing and virtual scroll calculations. */
  totalRows?: number;
  /** Number of rows in the data source that precede the returned `data` block. Since pages are lazy loaded, the page cache can have holes - only a contiguous block around the current scroll position is included in `data`. `offsetTop` tells the renderer how many rows come before this block, so it can position the rendered rows correctly within the full virtual scroll area. */
  offsetTop?: number;
  /** Metadata for value cells, facets, and headers. Merged into the ViewModel on construction and `updateData`. */
  metadata?: Partial<ViewModelMetadata>;
}

/**
 * ViewModel for flat tables: plain, grouped-row and tree grids.
 * - Plain table: `data` plus `columnFacets`, and optionally `rowFacet` for row labels.
 * - Grouped-row and tree grids: add a single row facet, `rowFacet`, holding the group labels, and `rowMeta`, holding
 *   per-row depth, leaf and expanded state. The depth defines the hierarchy, which the grid shows as indentation.
 *
 * When several fields make up the nesting (for example region, then country), `FacetDef.groupSchema` on the row facet
 * describes the field at each depth, so a header renderer can label them. See the
 * [grouped row table example](../../examples/dist/grouped-row-table.ts) and the
 * [row group tree header example](../../examples/dist/row-group-tree-header.ts).
 *
 * Supports pagination via `totalRows` and `offsetTop`. `vTrackDefs` holds one entry per column of `data`.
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
 */
export class FlattenedDataViewModel extends GridDataViewModel {
  #rowFacet?: (string | null)[];
  #rowMeta?: Uint8Array;

  /**
   * Creates the viewmodel from data you already have. While the data is still loading, create it with
   * `FlattenedDataViewModel.createBlank()` instead and fill it later with `updateData`.
   * @param params - Data and config for the viewmodel.
   */
  constructor(params: FlattenedDataViewModelParams) {
    super(params.data, params.columnFacets);
    this.#rowFacet = params.rowFacet;
    this.#rowMeta = params.rowMeta;
    this.init(params);
    this.updatePagination(params.totalRows, params.offsetTop);
    if (params.metadata) this.mergeMetadata(params.metadata);
  }

  /** Number of row facet levels: 1 when `rowFacet` is set, otherwise 0. Never more than 1, since nesting comes from `depth` in `rowMeta`. */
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
   * Marks the row as expanded. This only records the state, for example so a chevron renderer shows it at once;
   * it does not add the row's children to `data`. Glue code fetches the children (through the datamodel, if one is
   * in use) and passes the new rows to `updateData`, with this row marked expanded in their `rowMeta`.
   *
   * ```ts
   * // click handler in a row facet renderer
   * viewModel.expand(dataCtx.index);
   * ctx.render(viewModel);
   * const rows = await fetchChildren(viewModel.getSelectPath(dataCtx.index));
   * viewModel.updateData(rows);
   * ctx.render(viewModel);
   * ```
   * @param rowIndex - The row index to expand.
   */
  expand(rowIndex: number): void {
    this.#rowMeta![rowIndex] = this.#rowMeta![rowIndex] | EXPAND_MASK;
  }

  /**
   * Marks the row as collapsed. This only records the state; it does not remove the row's children from `data`.
   * Glue code removes them (through the datamodel, if one is in use) and passes the remaining rows to `updateData`.
   * @param rowIndex - The row index to collapse.
   */
  collapse(rowIndex: number): void {
    this.#rowMeta![rowIndex] = this.#rowMeta![rowIndex] & ~EXPAND_MASK;
  }

  /**
   * Flips the row between expanded and collapsed. This only records the state; it neither adds nor removes the
   * row's children. Glue code updates the rows (through the datamodel, if one is in use) and passes them to `updateData`.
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
    this.init(params);
    this.updatePagination(params.totalRows, params.offsetTop);
    if (params.metadata) this.mergeMetadata(params.metadata);
  }

  /** Clears the row facet and the row metadata, the row state this class adds on top of the base viewmodel. Must not be called directly: `reset()` calls it as part of resetting the whole viewmodel. */
  protected applyReset(): void {
    this.#rowFacet = undefined;
    this.#rowMeta = undefined;
  }

  /**
   * Given a row index, returns the labels from the outermost ancestor down to the row itself. A row index changes
   * whenever rows above it are added or removed, but the path does not, so use the path to identify a row outside the
   * viewmodel, for example when asking a datamodel to expand or collapse it.
   *
   * The ancestors are found among the loaded rows, so every ancestor of the row must be in `data`. A missing ancestor
   * leaves its entry `undefined`, e.g. `[undefined, "Japan"]` when only the Japan row is loaded. Whatever supplies the
   * rows must make sure this never happens (our datamodel provides this guarantee).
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
   * Returns the slice for the given range. Extends the base slice with single-level `rowFacets` and unpacked `rowMeta` for the visible rows.
   *
   * Not meant to be used as a public API. It is kept public only so that tests can call it. Use `getViewportData` instead, with `{ peek: true }` to read a range without changing the viewport.
   * @internal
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
