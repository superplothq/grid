/**
 * Hover effect
 *
 * Replace the grid's hover tint with an animated sweep, and set a hover from code.
 *
 * The table shows the monthly revenue of eight stores over one year, in thousands. When the pointer moves onto a row,
 * a light band sweeps across the row from left to right, and the row keeps a tint until the pointer leaves it. The
 * row header of the row gets the tint too. A button above the table, "Point at top store", hovers the row of the
 * store with the highest yearly revenue, with the same sweep. A move of the pointer over the table then hovers the
 * row under the pointer again.
 */
import Grid, { PivotDataViewModel, defaultHoverStyleRenderer } from "@superplot/grid/renderer";
import type { FacetData, HoverStyleRenderer } from "@superplot/grid/renderer";

const CELL_SWEEP_MS = 150;
const STAGGER_MS = 100;

// Hover and pressed feedback needs pseudo-classes. Inline styles cannot express them, so the styles come from a
// style element.
const BUTTON_STYLES = `
.example-button { font: inherit; color: inherit; background: color-mix(in srgb, currentColor 8%, transparent); border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 4px; padding: 4px 10px; cursor: pointer; transition: background-color 120ms; }
.example-button:hover { background: color-mix(in srgb, currentColor 16%, transparent); }
.example-button:active { background: color-mix(in srgb, currentColor 24%, transparent); }
`;

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const stores = ["Berlin", "Paris", "Madrid", "Rome", "Vienna", "Lisbon", "Prague", "Dublin"];
const storeSize = [1.15, 1.3, 0.9, 1.0, 0.85, 0.75, 0.95, 1.1];
const season = [0.8, 0.85, 0.95, 1.0, 1.05, 1.1, 1.2, 1.15, 1.0, 0.95, 1.05, 1.35];
const revenue = stores.map((_, s) => months.map((_, m) => Math.round(100 * storeSize[s] * season[m] + ((s * 7 + m * 11) % 17) - 8)));

// The viewmodel takes data column by column, so each array is one month with one value for each store.
const data = months.map((_, m) => stores.map((_, s) => revenue[s][m]));
const columnFacets: FacetData = [months];
const rowFacets: FacetData = [stores];

// Only rows must get a hover. With hoverEffect "row", a pointer on a column header still hovers that column, because
// a header hover covers the header's span. So the renderer keeps only the areas with rows and no columns.
//
// The sweep must look like one band that runs across the row from left to right. A hover only styles each cell,
// and no element spans the row, so each cell animates its own background. The band moves at an even speed, and each
// cell starts when the band leaves the cell to its left. The cells then read as one band.
//
// The grid writes the returned CSS into a stylesheet and calls the renderer again on each hover change. A cell that
// starts to match the rule starts the animation, so each new row sweeps once. The default renderer still gives the
// tint and the row header tint. The sweep rules come after it, so the default's background does not reset the
// sweep's background image.
const sweepHoverStyleRenderer: HoverStyleRenderer = (allRects, ctx) => {
  const rects = allRects.filter((rect) => rect.rows && !rect.cols);
  const { viewport } = ctx;
  const rules = [
    defaultHoverStyleRenderer(rects, ctx),
    "@keyframes hover-sweep { from { background-position: -100% 0; } to { background-position: 200% 0; } }",
  ];
  for (const rect of rects) {
    const rowFrom = Math.max(rect.rows?.[0] ?? viewport.y0, viewport.y0);
    const rowTo = Math.min(rect.rows?.[1] ?? viewport.y1 - 1, viewport.y1 - 1);
    const colFrom = Math.max(rect.cols?.[0] ?? viewport.x0, viewport.x0);
    const colTo = Math.min(rect.cols?.[1] ?? viewport.x1 - 1, viewport.x1 - 1);
    for (let r = rowFrom; r <= rowTo; r++) {
      for (let c = colFrom; c <= colTo; c++) {
        const delay = (r - rowFrom + c - colFrom) * STAGGER_MS;
        rules.push(
          `[data-grid-id="${ctx.gridId}"] .cell[data-cell-type="value"][data-row="${r}"][data-col="${c}"] {` +
          " background-image: linear-gradient(90deg, transparent, color-mix(in srgb, var(--highlight-base-color) 45%, transparent), transparent);" +
          " background-size: 50% 100%; background-repeat: no-repeat; background-position: 200% 0;" +
          ` animation: hover-sweep ${CELL_SWEEP_MS}ms linear ${delay}ms both; }`,
        );
      }
    }
  }
  return rules.join("\n");
};

// Steps:
// 1. Prepare a pivot grid with the stores as the row facet and the months as the column facet.
// 2. Keep the built-in row hover. Give the grid a hoverStyleRenderer that adds a sweep to the default tint.
// 3. Add a button above the grid. On click, hover the row of the top store with setHover.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  // The grid attaches a shadow root to the element it mounts on. So the grid gets its own child element, and the
  // toolbar stays outside the shadow root. The style element in the host element can then reach the button.
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

  const style = document.createElement("style");
  style.textContent = BUTTON_STYLES;
  const toolbar = document.createElement("div");
  toolbar.style.cssText = "display: flex; align-items: center; gap: 12px; font-size: 13px;";
  const topButton = document.createElement("button");
  topButton.className = "example-button";
  topButton.textContent = "Point at top store";
  const log = document.createElement("span");
  log.textContent = "Move the pointer over a row.";
  toolbar.append(topButton, log);

  const mountPoint = document.createElement("div");
  mountPoint.style.cssText = "flex: 1; min-height: 0; border: 1px solid color-mix(in srgb, currentColor 15%, transparent);";
  el.append(style, toolbar, mountPoint);

  // The pointer must hover whole rows, which is the built-in hover effect. Only the look changes, so the grid gets
  // a custom hoverStyleRenderer and keeps hoverEffect "row".
  const grid = new Grid({ theme: options.theme, hoverEffect: "row", hoverStyleRenderer: sweepHoverStyleRenderer }, mountPoint, "pivot");
  grid.data = new PivotDataViewModel({ data, columnFacets, rowFacets });
  grid.draw();

  // The button must point at a row without the pointer. setHover takes the same areas as the built-in effect, so
  // the row gets the same sweep and tint. The row index is the store's index in the data, the same as in the row
  // facet.
  topButton.addEventListener("click", () => {
    const totals = revenue.map((row) => row.reduce((a, b) => a + b, 0));
    const top = totals.indexOf(Math.max(...totals));
    grid.setHover([{ rows: [top, top] }]);
    log.textContent = `Top store: ${stores[top]}, ${totals[top]} for the year.`;
  });

  return () => el.replaceChildren();
}
