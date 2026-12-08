import { GridConfig } from "./grid-config";
import { GridDataViewModel } from "./grid-data-viewmodel";
import { BaseViewModel } from "./layout-proto";
import { PlaceCellFn } from "./mixins";
import { BaseSliceResult, ColAutoSizeConfig, HeaderCellContext } from "./types";

/**
 * Where a fixture sits in the grid for the current render.
 */
export interface BaseFixtureViewModel {
  /** The pixel offset to set as the cell's sticky `left`, `right`, `top` or `bottom`, for the fixture's edge. */
  offset: number;
  /** The 1-based CSS grid line the fixture occupies: a column for a vertical fixture, a row for a horizontal one. */
  track: number;
  /** CSS classes the grid fills in for this fixture, so its cells get the grid's fixture styles. Add your own classes to them and pass the result as `cls` to `placeCellInDom` for every cell, e.g. `cls: [...suggestedCls, "data"]`. */
  suggestedCls: string[];
}

/**
 * Base class of every fixture: a track on one edge of the grid.
 * See [Grid fixtures](../../docs/reference/grid-fixtures.md).
 */
export default abstract class PFixture {
  /** The viewmodel the grid shows. `undefined` until the grid first gets data. */
  data: GridDataViewModel | undefined;
  /** The grid config passed by user, merged with defaults */
  config: GridConfig;
  /** The grid's container element, which holds every cell. */
  con: HTMLElement;
  /** Places one of the fixture's cells in the grid. See {@link PlaceCellFn}. Provided by the layout. Places a cell in the grid and stamps the fixture identity attributes on it. */
  placeCellInDom: PlaceCellFn;

  /** Called by the grid when it is created. */
  constructor(config: GridConfig, con: HTMLElement, placeCellInDom: PlaceCellFn) {
    this.config = config;
    this.con = con;
    this.placeCellInDom = placeCellInDom;
  }

  /** Called by the grid each time it gets a viewmodel. A subclass that overrides it must call `super.setData`. */
  setData(data: GridDataViewModel): void {
    this.data = data;
  }

  /** A name for the fixture. */
  abstract viewModelKey(): string;

  /**
   * Called by the grid on every render: on each draw, on every scroll frame, when the viewport changes, and on any
   * other change that redraws the grid. Place each visible cell of the fixture with `placeCellInDom` and return all of
   * them, including cells that were already on screen. The grid adds them to the DOM, so do not append them yourself.
   *
   * The order of the cells in the array is the order they are placed in the layout. For a vertical fixture, the cells
   * are placed top to bottom, starting at the first visible row. For a horizontal fixture, they are placed left to
   * right. Use `null` for a position with no cell.
   *
   * A cell of a vertical fixture that spans several rows goes at the index of its first row, with `null` at the rows
   * it covers. Set the span with `extraStyles.rowspan` when placing the cell.
   * @param viewModel - The visible range, `x0`, `y0`, `x1`, `y1`, in the viewmodel's indexes.
   * @param fixtureViewModel - Where the fixture sits in the grid.
   * @param sliceData - The viewmodel's data for the visible range.
   */
  abstract getCellsToRender(
    viewModel: BaseViewModel,
    fixtureViewModel: BaseFixtureViewModel,
    sliceData: BaseSliceResult
  ): (HTMLElement | null)[];
}

/**
 * A fixture column on the left or right edge. It scrolls vertically with the data rows. Its header is one cell, level
 * with the column headers, that spans all column facet rows.
 */
export abstract class PVerticalFixture extends PFixture {
  #colSize: ColAutoSizeConfig = { strategy: "max-cell" };
  /**
   * Width strategy of the fixture.
   * @defaultValue `{ strategy: "max-cell" }`
   */
  get colSize(): ColAutoSizeConfig { return this.#colSize; }
  set colSize(value: ColAutoSizeConfig) { this.#colSize = value; }
  /**
   * Draws the fixture's header cell, which spans the column facet rows. Return `null` for an empty header.
   * @param ctx - The header cell to draw into.
   */
  abstract headerCell(ctx: HeaderCellContext): HTMLElement | HTMLElement[] | string | null;
}

/**
 * A fixture row above or below the data cells. It scrolls horizontally with the data columns.
 */
export abstract class PHorizontalFixture extends PFixture {
  /** The height of the fixture row, in pixels. */
  abstract getHeight(): number;
  /**
   * Draws the cell where the fixture row crosses a row facet column, once for each row facet level (`ctx.level`).
   * Return `undefined`, the default, for an empty cell, or `null` to hide it.
   * @param _ctx - The cell to draw into.
   */
  headerCell(_ctx: HeaderCellContext): HTMLElement | HTMLElement[] | string | null | undefined { return undefined; }
}
