/**
 * Render complete
 *
 * Follow each render with a status line and an overlay that stays next to one cell, without a redraw.
 *
 * The table shows 1,000 orders with their customer, region, amount and status. A line above the table tells which
 * rows and columns the grid has drawn, and it changes while the user scrolls. An amber outline marks the amount of
 * order 42, and a "Flagged for review" note sits after the last column of that row. Both move with the cell while
 * the table scrolls. When the cell scrolls out of the table, they hide, and they show again when the cell comes back.
 */
import Grid, { FlattenedDataViewModel } from "@superplot/grid/renderer";
import type { FacetData } from "@superplot/grid/renderer";

const NUM_ROWS = 1000;
const FLAGGED_ROW = 41;
const FLAGGED_COL = 3;

const columnFacets: FacetData = [["Order", "Customer", "Region", "Amount", "Status"]];
const customers = ["Acme", "Globex", "Initech", "Umbrella", "Hooli", "Stark", "Wayne", "Wonka"];
const regions = ["Europe", "Asia", "North America", "South America"];
const statuses = ["Open", "Shipped", "Delivered", "Returned"];

// The viewmodel takes data column by column, so each array is one column with one value for each order.
const data = [
  Array.from({ length: NUM_ROWS }, (_, r) => `#${r + 1}`),
  Array.from({ length: NUM_ROWS }, (_, r) => customers[(r * 5) % customers.length]),
  Array.from({ length: NUM_ROWS }, (_, r) => regions[(r * 3) % regions.length]),
  Array.from({ length: NUM_ROWS }, (_, r) => 50 + ((r * 37) % 950)),
  Array.from({ length: NUM_ROWS }, (_, r) => statuses[(r * 7) % statuses.length]),
];

// Steps:
// 1. Prepare a flat grid of 1,000 orders, with a status line above it and an outline and a note over it.
// 2. On each renderComplete, show the drawn rows and columns from the payload in the status line.
// 3. On each renderComplete, find the flagged cell in the DOM. Put the outline on it and the note after its row, or hide both.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

  const status = document.createElement("div");
  status.style.fontSize = "13px";

  // The note must sit over the grid, but outside the grid's own DOM, which the grid owns. So the note and the mount
  // point share a positioned wrapper, and the note is placed in the wrapper's coordinates.
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "position: relative; flex: 1; min-height: 0; display: flex;";
  const mountPoint = document.createElement("div");
  mountPoint.style.cssText = "flex: 1; min-width: 0; border: 1px solid color-mix(in srgb, currentColor 15%, transparent);";
  // The note must not cover other cells. So a transparent outline marks the flagged cell and keeps its text
  // readable, and the label sits after the last column of the row, where the table has no cells.
  const outline = document.createElement("div");
  outline.style.cssText = "position: absolute; z-index: 10; pointer-events: none; box-sizing: border-box;" +
    " border: 2px solid #f59e0b; border-radius: 2px;";
  outline.hidden = true;
  const note = document.createElement("div");
  note.textContent = "Flagged for review";
  note.style.cssText = "position: absolute; z-index: 10; pointer-events: none; padding: 2px 8px; border-radius: 4px;" +
    " font-size: 12px; white-space: nowrap; background: #f59e0b; color: #000000; transform: translateY(-50%);";
  note.hidden = true;
  wrapper.append(mountPoint, outline, note);
  el.append(status, wrapper);

  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");

  // The status line and the note must follow every scroll. The grid renders on every scroll frame and emits
  // renderComplete after the cells are in the DOM, so one handler updates both. The handler only changes elements
  // outside the grid. A draw from here would render again and emit renderComplete again, without end.
  grid.on("renderComplete", ({ x0, y0, x1, y1 }) => {
    status.textContent = `Drawn: rows ${y0 + 1} to ${y1} of ${NUM_ROWS}, columns ${x0 + 1} to ${x1}.`;

    // The grid creates cells only for the drawn range, so the flagged cell exists only while it is in that range.
    // The drawn range also has extra rows past the edges, so the marks show only when the cell is inside the grid's box.
    const rowCells = mountPoint.querySelectorAll<HTMLElement>(`.cell[data-cell-type="value"][data-row="${FLAGGED_ROW}"]`);
    const cell = Array.from(rowCells).find((c) => c.dataset.col === String(FLAGGED_COL));
    const box = mountPoint.getBoundingClientRect();
    const rect = cell?.getBoundingClientRect();
    if (!rect || rect.top < box.top || rect.bottom > box.bottom || rect.right > box.right) {
      outline.hidden = true;
      note.hidden = true;
      return;
    }
    const origin = wrapper.getBoundingClientRect();
    Object.assign(outline.style, {
      left: `${rect.left - origin.left}px`,
      top: `${rect.top - origin.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
    outline.hidden = false;

    const rowEnd = Math.max(...Array.from(rowCells, (c) => c.getBoundingClientRect().right));
    note.style.left = `${Math.min(rowEnd, box.right) - origin.left + 6}px`;
    note.style.top = `${rect.top - origin.top + rect.height / 2}px`;
    note.hidden = false;
  });

  grid.data = new FlattenedDataViewModel({ data, columnFacets });
  grid.draw();

  return () => el.replaceChildren();
}
