import { LayoutFixtureClasses } from "./types";
import { blankGridLoadingRenderer, LoadingRenderer } from "./loading-renderers";
import { defaultHoverStyleRenderer, HoverEffect, HoverStyleRenderer } from "./cell-events";

/**
 * Configuration for the grid renderer. Pass a partial `GridConfig` to the `Grid` constructor; missing fields use defaultConfig
 */
export interface GridConfig {
  /** Height in pixels used for data rows when no `VTrackDef.cellHeight` override is set. Default: `19`. */
  defaultCellHeight: number;
  /** Width in pixels used as the initial column width before auto-sizing measures actual content. Default: `50`. */
  defaultCellWidth: number;
  /** Number of extra rows and columns rendered beyond the visible viewport in each direction. Higher values reduce blank flashes during fast scrolling but increase DOM node count. Default: `2`. */
  overscan: number;
  /** When `true`, column facet cells render a drag handle on the right edge for interactive column resizing. Double-click the handle to auto-fit to content width. Default: `true`. */
  enableResizeUI: boolean;
  /** Width in pixels that one Alt+ArrowLeft or Alt+ArrowRight press on a focused leaf column header shrinks or widens the column by. Applies only when `enableResizeUI` is `true`. Default: `10`. */
  keyboardResizeStep: number;
  /** Fixture classes to instantiate on each edge of the grid. The layout creates one instance per class and positions them in array order. See [Grid fixtures](../../docs/reference/grid-fixtures.md). */
  fixtures: LayoutFixtureClasses;
  /** Name of the theme to apply. The grid resolves the theme via `getTheme(name)` and sets CSS custom properties on the grid container. Default: `"light"`. See [Grid theme](../../docs/reference/grid-theme.md). */
  theme: string;
  /** Controls how column widths update on scroll. `"max-seen"` keeps the widest measurement seen so far (columns only grow). `"dynamic"` re-measures every frame (columns can shrink when wide content scrolls out). Default: `"max-seen"`. */
  columnAutosizingStrategyOnScroll: "dynamic" | "max-seen";
  /** With pagination, how long in milliseconds the grid waits after scrolling stops before it asks for the rows the viewmodel does not hold (the `viewDataEmpty` event). A fast scroll then asks once, not once per frame. Default: `150`. */
  dataFetchDebounceMs: number;
  /** Draws the surface shown while the viewmodel's data is in transit. Called once when the grid enters that state, with a container that fills the mount point. Default: {@link blankGridLoadingRenderer}. See [Loading state](../../docs/reference/grid.md#loading-state). */
  loadingRenderer: LoadingRenderer;
  /** Built-in hover effect driven by the grid's own `cellMouseOver` / `cellMouseOut` events. `"row"` tints the hovered row, `"column"` the column, `"cross"` both, `"cell"` the single cell. Hovering a facet cell tints its full span in every mode. `"none"` disables it; call `setHover()` from your own listeners instead. Default: `"row"`. */
  hoverEffect: HoverEffect;
  /**
   * Builds the CSS for the hover effect. The grid shows a hover by writing CSS rules that target the hovered cells,
   * not by restyling the cells. Hover changes too fast to redraw cells for it, so the grid calls this renderer and
   * puts the returned CSS in a stylesheet, which the rendered cells match. The grid calls it again on every hover
   * change and after every render, and replaces the stylesheet each time. When the hover ends, the stylesheet is
   * cleared. See {@link HoverStyleRenderer}.
   */
  hoverStyleRenderer: HoverStyleRenderer;
  /**
   * Name of the grid that screen readers announce when focus enters it, e.g. `"Sales by region"`. Use it when the
   * page shows no title for the grid. When it does, use `ariaLabelledBy` instead, so the name always matches the
   * visible title.
   *
   * ```ts
   * new Grid({ ariaLabel: "Sales by region" }, mountPoint);
   * ```
   */
  ariaLabel?: string;
  /**
   * Id of an element on the page whose text names the grid, usually the heading above it. Screen readers announce
   * that text when focus enters the grid.
   *
   * ```html
   * <h2 id="sales-title">Sales by region</h2>
   * <div id="grid-mount"></div>
   * ```
   * ```ts
   * new Grid({ ariaLabelledBy: "sales-title" }, document.getElementById("grid-mount")!);
   * ```
   */
  ariaLabelledBy?: string;
  /** When `true`, the grid draws a ring, colored by the theme's `--focus-ring-color`, around the cell that has keyboard focus. Turn it off only to draw your own indicator, e.g. with a `.cell:focus-visible` rule. Default: `true`. */
  showFocusRing: boolean;
  /** When `true`, the grid keeps its cells in the DOM in the order they appear on screen, row by row and left to right. Screen readers read cells, and find the row and column headers of a cell, in DOM order. Without it, cells that scroll into view are added at the end, so a scrolled grid can be read in the wrong order. Default: `false`. */
  applyDomOrderOfCells: boolean;
}

export const defaultConfig: GridConfig = {
  defaultCellHeight: 19,
  defaultCellWidth: 50,
  overscan: 2,
  enableResizeUI: true,
  keyboardResizeStep: 10,
  theme: "light",
  columnAutosizingStrategyOnScroll: "max-seen",
  dataFetchDebounceMs: 150,
  loadingRenderer: blankGridLoadingRenderer,
  hoverEffect: "row",
  hoverStyleRenderer: defaultHoverStyleRenderer,
  showFocusRing: true,
  applyDomOrderOfCells: false,
  fixtures: {
    top: [],
    left: [],
    bottom: [],
    right: [],
  },
};
