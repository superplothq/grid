/**
 * Scroll to
 *
 * Scroll a large flat grid to a row or a column, and see that the number of cells in the DOM stays the same.
 *
 * The table has 1,000 rows and 100 columns. Each cell shows its row and column, for example "R12 C34". Above the
 * table, the user types a row number from 0 to 999 or a column number from 0 to 99, then clicks the button next to
 * it. The grid scrolls so that row or column is the first one in view. A line next to the buttons shows the number
 * of DOM elements in the grid after each render, also when the user scrolls by hand. The number stays almost the same wherever the grid scrolls.
 */
import Grid, { FlattenedDataViewModel } from "@superplot/grid/renderer";
import type { FacetData } from "@superplot/grid/renderer";

const NUM_ROWS = 1000;
const NUM_COLS = 100;

// Hover and pressed feedback needs pseudo-classes. Inline styles cannot express them, so the styles come from a
// style element.
const CONTROL_STYLES = `
.example-button { font: inherit; color: inherit; background: color-mix(in srgb, currentColor 8%, transparent); border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 4px; padding: 4px 10px; cursor: pointer; transition: background-color 120ms; }
.example-button:hover { background: color-mix(in srgb, currentColor 16%, transparent); }
.example-button:active { background: color-mix(in srgb, currentColor 24%, transparent); }
.example-input { font: inherit; color: inherit; background: transparent; border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 4px; padding: 4px 6px; width: 64px; }
`;

const columnFacets: FacetData = [Array.from({ length: NUM_COLS }, (_, c) => `C${c}`)];

// The user must see which row and column are in view after a scroll. So each cell shows its own row and column.
const data = Array.from({ length: NUM_COLS }, (_, c) => Array.from({ length: NUM_ROWS }, (_, r) => `R${r} C${c}`));

// Steps:
// 1. Prepare a flat grid with 1,000 rows and 100 columns, and a toolbar above it.
// 2. Add a row input and a column input, each capped by the number of rows or columns, with a button next to each.
// 3. On a button click, scroll the grid to the row or column with scrollTo.
// 4. On each renderComplete, count the DOM elements in the grid and show the count in the toolbar.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  // The grid attaches a shadow root to the element it mounts on. So the grid gets its own child element, and the
  // toolbar stays outside the shadow root. The style element in the host element can then reach the controls.
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

  const style = document.createElement("style");
  style.textContent = CONTROL_STYLES;
  const toolbar = document.createElement("div");
  toolbar.style.cssText = "display: flex; flex-wrap: wrap; align-items: center; gap: 12px; font-size: 13px;";

  // The user must not scroll past the last row or column. So each input is capped at the last index.
  const makeControl = (label: string, max: number) => {
    const input = document.createElement("input");
    input.className = "example-input";
    input.type = "number";
    input.min = "0";
    input.max = String(max);
    input.value = "0";
    const button = document.createElement("button");
    button.className = "example-button";
    button.textContent = label;
    const group = document.createElement("span");
    group.style.cssText = "display: inline-flex; align-items: center; gap: 6px;";
    group.append(input, button);
    toolbar.append(group);
    return { input, button, value: () => Math.max(0, Math.min(max, Math.floor(Number(input.value) || 0))) };
  };
  const rowControl = makeControl("Scroll to row", NUM_ROWS - 1);
  const colControl = makeControl("Scroll to column", NUM_COLS - 1);
  const count = document.createElement("span");
  toolbar.append(count);

  const mountPoint = document.createElement("div");
  mountPoint.style.cssText = "flex: 1; min-height: 0; border: 1px solid color-mix(in srgb, currentColor 15%, transparent);";
  el.append(style, toolbar, mountPoint);

  // The table has no row labels, so a flat grid with column facets only is enough.
  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");

  // The count must show that the grid creates cells only for the rows and columns in view, and it must match the
  // cells after each scroll. The grid draws the new cells after the scroll position changes and then emits
  // renderComplete, so the count updates on that event. The grid keeps its frame in a shadow root on the mount
  // point and slots the cells into the mount point itself. So the count adds the elements of both trees.
  grid.on("renderComplete", () => {
    const total = mountPoint.querySelectorAll("*").length + mountPoint.shadowRoot!.querySelectorAll("*").length;
    count.textContent = `DOM elements in the grid: ${total}`;
  });

  grid.data = new FlattenedDataViewModel({ data, columnFacets });
  grid.draw();

  rowControl.button.addEventListener("click", () => grid.scrollTo("row", rowControl.value()));
  colControl.button.addEventListener("click", () => grid.scrollTo("column", colControl.value()));

  return () => el.replaceChildren();
}
