/**
 * Simple pivot
 *
 * A pivot grid with quarters over measures on the column axis and regions on the row axis.
 *
 * A `PivotDataViewModel` adds row facets to the base viewmodel. Both facet axes are stored level-major,
 * `columnFacets[level][colIndex]` and `rowFacets[level][rowIndex]`, and `data` is column-major,
 * `data[colIndex][rowIndex]`, so value `i` of every data column belongs to row facet entry `i`.
 *
 * - "Q1" and "Q2" repeat on consecutive columns, so each merges into one header cell over its measures.
 * - The row facet column is drawn to the left of the data, one cell per region.
 */
import Grid, { PivotDataViewModel } from "@superplot/grid/renderer";
import type { FacetData } from "@superplot/grid/renderer";

const columnFacets: FacetData = [
  ["Q1", "Q1", "Q2", "Q2"],                  // level 0: quarter
  ["Revenue", "Cost", "Revenue", "Cost"],    // level 1: measure
];

const rowFacets: FacetData = [["Europe", "Asia"]];

// One array per column, one value per row: [Europe, Asia]
const data = [
  [10, 30],   // Q1 Revenue
  [4, 12],    // Q1 Cost
  [20, 40],   // Q2 Revenue
  [8, 16],    // Q2 Cost
];

export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const mountPoint = document.createElement("div");
  mountPoint.style.height = "100%";
  el.append(mountPoint);

  const grid = new Grid({ theme: options.theme }, mountPoint, "pivot");
  grid.data = new PivotDataViewModel({ data, columnFacets, rowFacets });
  grid.draw();

  return () => mountPoint.remove();
}
